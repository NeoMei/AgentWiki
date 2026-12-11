import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import {
  AGENT_ACCESS_ROLES,
  type AgentAccessRole,
} from '@neomei/agentwiki-sync-protocol';
import { LocalSyncInstallationService } from '../core/agent/local-sync-installation.service';
import { UniHubQuotaService } from '../billing/unihub-quota.service';
import { BusinessException } from '../core/filters/business-error';
import { isSupportedLocalSyncVersion } from '../core/local-sync-version';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../database/redis.service';
import { lockConnectionOwner, readPersonalKeyRotation } from '../core/user/personal-key-rotation';
import { assertCurrentOnboardingAuthorization } from './onboarding-authorization';
import type { OnboardingPrincipal } from './onboarding-token.guard';
import {
  hashServerPlan,
  normalizeServerPlan,
  type NormalizedServerPlan,
  type ServerPlan,
} from './onboard.types';

const REPLAY_TTL_SECONDS = 600;
const EXECUTION_LEASE_MS = 30_000;
const LOSER_WAIT_MS = 2_000;
const INITIAL_BACKOFF_MS = 20;
const MAX_BACKOFF_MS = 200;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{16,128}$/;
const REQUIRED_CAPABILITIES = [
  'bootstrap:space',
  'bootstrap:agent',
  'bootstrap:installation',
].sort();

type ExecutionFence = {
  executionId: string;
  generation: number;
};

type ResourceIds = {
  spaceId: string;
  agentId: string;
  pendingInstallationId?: string;
  pendingInstallationRotation?: number;
};

type BootstrapResources = {
  ids: ResourceIds;
  space: { id: string; name: string };
  agent: { id: string; name: string };
};

export type OnboardBootstrapResponse = {
  space: { id: string; name: string };
  agent: { id: string; name: string };
  grant: { role: AgentAccessRole; scopes: string[] };
  installation: { code: string; installationId: string; expiresAt: string };
};

type BootstrapRecord = {
  id: string;
  deviceSessionId: string;
  idempotencyKeyHash: string;
  serverPlanHash: string;
  status: string;
  executionId: string | null;
  generation: number;
  leaseExpiresAt: Date | null;
  resourceIds: unknown;
  resultHash: string | null;
  updatedAt: Date;
};

type Claim = {
  record: BootstrapRecord;
  fence: ExecutionFence | null;
  previous: BootstrapRecord | null;
};

class LostBootstrapOwnershipError extends Error {}
class AmbiguousReplayStateError extends Error {}
class ReplayNotSavedError extends Error {}

@Injectable()
export class OnboardBootstrapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly installations: LocalSyncInstallationService,
    private readonly config: ConfigService,
    @Optional() private readonly quota?: UniHubQuotaService,
  ) {}

  async listSpaces(context: OnboardingPrincipal) {
    if (!['full-onboarding', 'agent-connect'].includes(context.purpose)) throw new BusinessException('AUTH_DENIED');
    const spaces = await this.prisma.space.findMany({
      where: {deletedAt: null, members: {some: {userId: context.userId, role: {in: ['owner', 'admin']}}}},
      select: {id: true, name: true}, orderBy: [{name: 'asc'}, {id: 'asc'}],
    });
    return {spaces};
  }

  async bootstrap(
    context: OnboardingPrincipal,
    idempotencyKey: unknown,
    plan: ServerPlan,
    suppliedPlanHash: string,
  ): Promise<OnboardBootstrapResponse> {
    const key = this.validateIdempotencyKey(idempotencyKey);
    const normalized = normalizeServerPlan(plan);
    const canonicalPlanHash = hashServerPlan(plan);
    this.assertAuthorizedPlan(context, normalized, suppliedPlanHash, canonicalPlanHash);
    await this.currentRotation(context);
    const keyHash = this.hash(key);
    const claim = await this.claim(context.sessionId, keyHash, canonicalPlanHash);

    if (!this.sameRequest(claim.record, context.sessionId, keyHash, canonicalPlanHash)) {
      throw new BusinessException('ONBOARDING_REPLAY_MISMATCH');
    }
    if (!claim.fence) {
      if (claim.record.status === 'completed') {
        return this.readCompletedReplay(claim.record, context, normalized);
      }
      const replay = await this.waitForWinner(
        context,
        normalized,
        keyHash,
        canonicalPlanHash,
      );
      if (replay) return replay;
      throw this.retryable('Onboarding bootstrap is still running; retry the same request');
    }

    return this.executeClaim(context, normalized, { ...claim, fence: claim.fence });
  }

  private async executeClaim(
    context: OnboardingPrincipal,
    plan: NormalizedServerPlan,
    claim: Claim & { fence: ExecutionFence },
  ): Promise<OnboardBootstrapResponse> {
    const { fence } = claim;
    let resources: BootstrapResources | null = null;
    let issuedInstallationId: string | null = null;
    let issuedInstallationPersisted = false;
    let replayKnownSaved = false;
    let completed = false;
    try {
      await this.renew(claim.record.id, fence);
      resources = claim.record.resourceIds
        ? await this.loadResources(
          this.resourceIds(claim.record.resourceIds),
          context.userId,
          plan,
        )
        : await this.createResources(
          claim.record.id,
          fence,
          context,
          plan,
        );

      const recovered = await this.recoverPreviousExecution(
        context,
        plan,
        claim,
        resources,
      );
      if (recovered) return recovered;

      await this.renew(claim.record.id, fence);
      const installation = await this.installations.issueForBootstrap({
        ownerId: context.userId,
        agentId: resources.agent.id,
        spaceId: resources.space.id,
        role: plan.role,
        pluginVersion: plan.packageVersion,
        serverUrl: this.publicApiUrl(),
        onboarding: context,
      });
      issuedInstallationId = installation.installationId;
      await this.renew(claim.record.id, fence);

      resources.ids = {
        ...resources.ids,
        pendingInstallationId: installation.installationId,
        pendingInstallationRotation: installation.personalKeyRotation,
      };
      await this.persistResourceIds(claim.record.id, fence, resources.ids);
      issuedInstallationPersisted = true;
      const response = this.response(resources, plan.role, plan.scopes, installation);
      // Bootstrap is the receipt for the exact confirmed plan. Older CLI versions
      // compare this name byte-for-byte; the Space record itself is trimmed.
      if (plan.space.mode === 'create') response.space.name = plan.space.name;
      const serialized = JSON.stringify(response);
      const resultHash = this.hash(serialized);

      await this.renew(claim.record.id, fence);
      replayKnownSaved = await this.storeReplayWithReadback(
        claim.record.id,
        fence,
        serialized,
        resultHash,
      );
      if (!replayKnownSaved) throw new ReplayNotSavedError('Replay response was not saved');
      await this.renew(claim.record.id, fence);

      const completion = await this.prisma.onboardingBootstrap.updateMany({
        where: this.runningFenceWhere(claim.record.id, fence),
        data: { status: 'completed', resultHash, leaseExpiresAt: null },
      });
      if (completion.count !== 1) throw new LostBootstrapOwnershipError();
      completed = true;
      await this.assertInstallationCurrent(context, resources.ids);
      await this.consumeToken(context, fence);
      return response;
    } catch (error) {
      if (error instanceof AmbiguousReplayStateError) {
        throw this.retryable('Onboarding replay persistence is uncertain; retry the same request');
      }
      if (error instanceof LostBootstrapOwnershipError) {
        if (issuedInstallationId && resources && !issuedInstallationPersisted) {
          await this.revokeBestEffort(context.userId, resources.agent.id, issuedInstallationId);
        }
        throw this.retryable('Onboarding execution ownership changed; retry the same request');
      }
      if (completed || replayKnownSaved) throw error;

      if (issuedInstallationId && resources) {
        const revoked = await this.revokeBestEffort(
          context.userId,
          resources.agent.id,
          issuedInstallationId,
        );
        if (revoked) {
          resources.ids = this.withoutPendingInstallation(resources.ids);
          await this.persistResourceIdsBestEffort(claim.record.id, fence, resources.ids);
        }
      }
      await this.deleteOwnedReplayBestEffort(claim.record.id, fence);
      await this.markFailed(claim.record.id, fence);
      throw error;
    }
  }

  private async claim(
    deviceSessionId: string,
    idempotencyKeyHash: string,
    serverPlanHash: string,
  ): Promise<Claim> {
    const fence = { executionId: randomUUID(), generation: 1 };
    const leaseExpiresAt = this.newLease();
    try {
      const record = await this.prisma.onboardingBootstrap.create({
        data: {
          deviceSessionId,
          idempotencyKeyHash,
          serverPlanHash,
          status: 'running',
          executionId: fence.executionId,
          generation: fence.generation,
          leaseExpiresAt,
        },
      });
      return { record: record as BootstrapRecord, fence, previous: null };
    } catch (error) {
      if (!this.isUniqueConstraint(error)) throw error;
    }

    const existing = await this.findBootstrap(deviceSessionId);
    if (!existing) throw this.retryable('Onboarding bootstrap claim disappeared; retry');
    if (!this.sameRequest(existing, deviceSessionId, idempotencyKeyHash, serverPlanHash)) {
      return { record: existing, fence: null, previous: null };
    }
    if (existing.status === 'completed') {
      return { record: existing, fence: null, previous: null };
    }
    if (!this.canTakeOver(existing)) {
      return { record: existing, fence: null, previous: null };
    }

    const nextFence = { executionId: randomUUID(), generation: existing.generation + 1 };
    const takeover = await this.prisma.onboardingBootstrap.updateMany({
      where: {
        id: existing.id,
        status: existing.status,
        executionId: existing.executionId,
        generation: existing.generation,
        leaseExpiresAt: existing.leaseExpiresAt,
      },
      data: {
        status: 'running',
        executionId: nextFence.executionId,
        generation: { increment: 1 },
        leaseExpiresAt: this.newLease(),
      },
    });
    if (takeover.count !== 1) {
      const latest = await this.findBootstrap(deviceSessionId);
      if (!latest) throw this.retryable('Onboarding bootstrap claim disappeared; retry');
      return { record: latest, fence: null, previous: null };
    }
    return {
      record: {
        ...existing,
        status: 'running',
        executionId: nextFence.executionId,
        generation: nextFence.generation,
        leaseExpiresAt: this.newLease(),
      },
      fence: nextFence,
      previous: existing,
    };
  }

  private async recoverPreviousExecution(
    context: OnboardingPrincipal,
    plan: NormalizedServerPlan,
    claim: Claim & { fence: ExecutionFence },
    resources: BootstrapResources,
  ): Promise<OnboardBootstrapResponse | null> {
    const previous = claim.previous;
    if (!previous?.executionId) return null;
    const previousFence = {
      executionId: previous.executionId,
      generation: previous.generation,
    };
    const previousKey = this.replayKey(previous.id, previousFence);

    if (previous.status === 'failed') {
      await this.renew(claim.record.id, claim.fence);
      await this.redis.deleteStrict(previousKey);
      await this.revokePreviousPending(context.userId, claim, resources);
      return null;
    }

    let serialized: string | null;
    try {
      serialized = await this.redis.getStrict(previousKey);
    } catch {
      throw new AmbiguousReplayStateError();
    }
    if (!serialized || (resources.ids.pendingInstallationRotation ?? 0) !== await this.currentRotation(context)) {
      await this.revokePreviousPending(context.userId, claim, resources);
      return null;
    }

    let response: OnboardBootstrapResponse;
    try {
      response = this.parseReplay(serialized);
      this.assertRecoveredReplay(response, resources, plan.role, plan.scopes);
    } catch {
      await this.renew(claim.record.id, claim.fence);
      await this.redis.deleteStrict(previousKey);
      await this.revokePreviousPending(context.userId, claim, resources);
      return null;
    }

    const canonical = JSON.stringify(response);
    const resultHash = this.hash(canonical);
    await this.renew(claim.record.id, claim.fence);
    const copied = await this.storeReplayWithReadback(
      claim.record.id,
      claim.fence,
      canonical,
      resultHash,
    );
    if (!copied) throw new AmbiguousReplayStateError();
    await this.renew(claim.record.id, claim.fence);
    await this.redis.deleteStrict(previousKey);
    const completion = await this.prisma.onboardingBootstrap.updateMany({
      where: this.runningFenceWhere(claim.record.id, claim.fence),
      data: { status: 'completed', resultHash, leaseExpiresAt: null },
    });
    if (completion.count !== 1) throw new LostBootstrapOwnershipError();
    await this.assertInstallationCurrent(context, resources.ids);
    await this.consumeToken(context, claim.fence);
    return response;
  }

  private async revokePreviousPending(
    ownerId: string,
    claim: Claim & { fence: ExecutionFence },
    resources: BootstrapResources,
  ): Promise<void> {
    if (!resources.ids.pendingInstallationId) return;
    await this.renew(claim.record.id, claim.fence);
    try {
      await this.installations.revoke(
        ownerId,
        resources.agent.id,
        resources.ids.pendingInstallationId,
      );
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
    resources.ids = this.withoutPendingInstallation(resources.ids);
    await this.persistResourceIds(claim.record.id, claim.fence, resources.ids);
  }

  private async readCompletedReplay(
    record: BootstrapRecord,
    context: OnboardingPrincipal,
    plan: NormalizedServerPlan,
  ): Promise<OnboardBootstrapResponse> {
    if (!record.executionId || !record.resultHash) {
      throw this.retryable('Completed onboarding result is unavailable');
    }
    const rotation = await this.currentRotation(context);
    const ids = record.resourceIds ? this.resourceIds(record.resourceIds) : undefined;
    const rotated = (ids?.pendingInstallationRotation ?? 0) !== rotation;
    if (rotated) {
      if (context.purpose === 'agent-connect') return this.reissueCompleted(record, context, plan);
      throw new BusinessException('AUTH_EXPIRED');
    }
    const fence = { executionId: record.executionId, generation: record.generation };
    let serialized: string | null;
    try {
      serialized = await this.redis.getStrict(this.replayKey(record.id, fence));
    } catch {
      throw this.retryable('Completed onboarding result is temporarily unavailable');
    }
    if (!serialized) {
      if (context.purpose === 'agent-connect') return this.reissueCompleted(record, context, plan);
      throw this.retryable('Completed onboarding result is unavailable');
    }
    const response = this.parseReplay(serialized);
    if (this.hash(JSON.stringify(response)) !== record.resultHash) {
      throw new BusinessException(
        'ONBOARDING_REPLAY_MISMATCH',
        'Saved onboarding result is inconsistent',
      );
    }
    if (context.purpose === 'agent-connect') {
      await this.loadResources(this.resourceIds(record.resourceIds), context.userId, plan);
      if (new Date(response.installation.expiresAt).getTime() <= Date.now()) return this.reissueCompleted(record, context, plan);
    }
    await this.assertInstallationCurrent(context, ids);
    await this.consumeToken(context, fence);
    return response;
  }

  private async reissueCompleted(record: BootstrapRecord, context: OnboardingPrincipal, plan: NormalizedServerPlan) {
    // Recheck the original resources before claiming a new installation generation.
    // The unique deviceSessionId and unchanged plan/key fence prohibit creating duplicates.
    await this.loadResources(this.resourceIds(record.resourceIds), context.userId, plan);
    const fence = {executionId: randomUUID(), generation: record.generation + 1};
    const leaseExpiresAt = this.newLease();
    const changed = await this.prisma.onboardingBootstrap.updateMany({
      where: {id: record.id, status: 'completed', executionId: record.executionId, generation: record.generation, resultHash: record.resultHash},
      data: {status: 'running', executionId: fence.executionId, generation: fence.generation, leaseExpiresAt},
    });
    if (!changed.count) throw this.retryable('Concurrent onboarding receipt renewal; retry the same request');
    return this.executeClaim(context, plan, {
      record: {...record, status: 'running', ...fence, leaseExpiresAt}, fence,
      previous: {...record, status: 'failed'},
    });
  }

  private async waitForWinner(
    context: OnboardingPrincipal,
    plan: NormalizedServerPlan,
    idempotencyKeyHash: string,
    serverPlanHash: string,
  ): Promise<OnboardBootstrapResponse | null> {
    const deviceSessionId = context.sessionId;
    const deadline = Date.now() + LOSER_WAIT_MS;
    let delay = INITIAL_BACKOFF_MS;
    while (Date.now() < deadline) {
      const remaining = deadline - Date.now();
      await this.pause(Math.min(delay, remaining));
      const latest = await this.findBootstrap(deviceSessionId);
      if (!latest || !this.sameRequest(latest, deviceSessionId, idempotencyKeyHash, serverPlanHash)) {
        throw new BusinessException('ONBOARDING_REPLAY_MISMATCH');
      }
      if (latest.status === 'completed') {
        return this.readCompletedReplay(latest, context, plan);
      }
      if (latest.status === 'failed') return null;
      delay = Math.min(delay * 2, MAX_BACKOFF_MS);
    }
    return null;
  }

  private async createResources(
    bootstrapId: string,
    fence: ExecutionFence,
    context: OnboardingPrincipal,
    plan: NormalizedServerPlan,
  ): Promise<BootstrapResources> {
    const { userId, sessionId: deviceSessionId } = context;
    return this.prisma.$transaction(async (tx) => {
      await lockConnectionOwner(tx, userId);
      await assertCurrentOnboardingAuthorization(tx, context);
      if (plan.space.mode === 'create') {
        await this.quota?.assertCanCreateSpace(userId, undefined, tx);
      }
      const space = plan.space.mode === 'create'
        ? await tx.space.create({
          data: {
            name: plan.space.name.trim(),
            slug: `${this.slugify(plan.space.name) || 'space'}-${this.hash(deviceSessionId).slice(0, 16)}`,
            visibility: 'private',
            approvalPolicy: 'no-review',
            members: { create: { userId, role: 'owner' } },
          },
        })
        : await tx.space.findFirst({
          where: {
            id: plan.space.id,
            deletedAt: null,
            members: { some: { userId, role: { in: ['owner', 'admin'] } } },
          },
        });
      if (!space) throw new BusinessException('SPACE_ACCESS_DENIED');

      await this.quota?.assertCanCreateAgent(userId, undefined, tx);
      const agent = await tx.agent.create({
        data: {
          ownerId: userId,
          name: plan.agentName,
          approvalMode: plan.role === 'publisher' ? 'scoped-auto-publish' : 'always-review',
        },
      });
      const ids: ResourceIds = { spaceId: space.id, agentId: agent.id };
      const persisted = await tx.onboardingBootstrap.updateMany({
        where: this.runningFenceWhere(bootstrapId, fence),
        data: { resourceIds: ids as Prisma.InputJsonValue },
      });
      if (persisted.count !== 1) throw new LostBootstrapOwnershipError();
      return {
        ids,
        space: { id: space.id, name: space.name },
        agent: { id: agent.id, name: agent.name },
      };
    });
  }

  private async loadResources(
    ids: ResourceIds,
    userId: string,
    plan: NormalizedServerPlan,
  ): Promise<BootstrapResources> {
    const space = await this.prisma.space.findFirst({
      where: {
        id: ids.spaceId,
        deletedAt: null,
        members: { some: { userId, role: { in: ['owner', 'admin'] } } },
      },
    });
    if (!space) throw new BusinessException('SPACE_ACCESS_DENIED');
    // Space policy is owner-controlled and was not part of the confirmed plan.
    // Keep historical defaults and later owner choices intact when resuming.
    if (plan.space.mode === 'create'
      && !['always-review', 'no-review', 'scoped-auto-publish'].includes(space.approvalPolicy)) {
      throw new BusinessException(
        'RESOURCE_CONFLICT',
        'Onboarding-created Space policy is inconsistent',
      );
    }

    const agent = await this.prisma.agent.findUnique({ where: { id: ids.agentId } });
    if (
      !agent
      || agent.ownerId !== userId
      || agent.name !== plan.agentName
      || agent.approvalMode !== (plan.role === 'publisher' ? 'scoped-auto-publish' : 'always-review')
      || agent.status !== 'active'
      || agent.revokedAt
    ) {
      throw new BusinessException('RESOURCE_CONFLICT', 'Onboarding bootstrap resources are unavailable');
    }
    return {
      ids,
      space: { id: space.id, name: space.name },
      agent: { id: agent.id, name: agent.name },
    };
  }

  private async storeReplayWithReadback(
    bootstrapId: string,
    fence: ExecutionFence,
    serialized: string,
    expectedHash: string,
  ): Promise<boolean> {
    const key = this.replayKey(bootstrapId, fence);
    try {
      await this.redis.setStrict(key, serialized, REPLAY_TTL_SECONDS);
      return true;
    } catch {
      let readBack: string | null;
      try {
        readBack = await this.redis.getStrict(key);
      } catch {
        throw new AmbiguousReplayStateError();
      }
      if (!readBack) return false;
      try {
        const sanitized = this.parseReplay(readBack);
        if (this.hash(JSON.stringify(sanitized)) === expectedHash) return true;
      } catch {
        // A definite mismatch is safe to clean up under the current fence.
      }
      await this.renew(bootstrapId, fence);
      await this.redis.deleteStrict(key);
      return false;
    }
  }

  private async renew(bootstrapId: string, fence: ExecutionFence): Promise<void> {
    const now = new Date();
    const renewed = await this.prisma.onboardingBootstrap.updateMany({
      where: {
        ...this.runningFenceWhere(bootstrapId, fence),
        leaseExpiresAt: { gt: now },
      },
      data: { leaseExpiresAt: new Date(now.getTime() + EXECUTION_LEASE_MS) },
    });
    if (renewed.count !== 1) throw new LostBootstrapOwnershipError();
  }

  private async persistResourceIds(
    bootstrapId: string,
    fence: ExecutionFence,
    ids: ResourceIds,
  ): Promise<void> {
    const persisted = await this.prisma.onboardingBootstrap.updateMany({
      where: this.runningFenceWhere(bootstrapId, fence),
      data: { resourceIds: ids as Prisma.InputJsonValue },
    });
    if (persisted.count !== 1) throw new LostBootstrapOwnershipError();
  }

  private async persistResourceIdsBestEffort(
    bootstrapId: string,
    fence: ExecutionFence,
    ids: ResourceIds,
  ): Promise<void> {
    try {
      await this.persistResourceIds(bootstrapId, fence, ids);
    } catch {
      // A newer generation owns recovery state.
    }
  }

  private async markFailed(bootstrapId: string, fence: ExecutionFence): Promise<void> {
    try {
      await this.prisma.onboardingBootstrap.updateMany({
        where: this.runningFenceWhere(bootstrapId, fence),
        data: { status: 'failed', leaseExpiresAt: null },
      });
    } catch {
      // Preserve the original error; stale ownership cannot change newer state.
    }
  }

  private async consumeToken(context: OnboardingPrincipal, fence: ExecutionFence): Promise<void> {
    const consumed = await this.prisma.onboardingDeviceSession.updateMany({
      where: {
        id: context.sessionId,
        status: 'authorized',
        onboardingTokenHash: context.tokenHash,
        tokenConsumedAt: null,
        bootstrap: {
          is: {
            executionId: fence.executionId,
            generation: fence.generation,
            status: 'completed',
          },
        },
      },
      data: { tokenConsumedAt: new Date() },
    });
    if (consumed.count === 0) {
      const current = await this.findBootstrap(context.sessionId);
      if (
        !current
        || current.status !== 'completed'
        || current.executionId !== fence.executionId
        || current.generation !== fence.generation
      ) throw new LostBootstrapOwnershipError();
    }
  }

  private async deleteOwnedReplayBestEffort(
    bootstrapId: string,
    fence: ExecutionFence,
  ): Promise<void> {
    try {
      await this.renew(bootstrapId, fence);
      await this.redis.deleteStrict(this.replayKey(bootstrapId, fence));
    } catch {
      // Keep uncertain state fenced for a later exact recovery.
    }
  }

  private async revokeBestEffort(
    ownerId: string,
    agentId: string,
    installationId: string,
  ): Promise<boolean> {
    try {
      await this.installations.revoke(ownerId, agentId, installationId);
      return true;
    } catch {
      return false;
    }
  }

  private response(
    resources: BootstrapResources,
    role: AgentAccessRole,
    scopes: string[],
    installation: { code: string; installationId: string; expiresAt: string },
  ): OnboardBootstrapResponse {
    return {
      space: resources.space,
      agent: resources.agent,
      grant: { role, scopes: [...scopes] },
      installation: {
        code: installation.code,
        installationId: installation.installationId,
        expiresAt: installation.expiresAt,
      },
    };
  }

  private parseReplay(serialized: string): OnboardBootstrapResponse {
    try {
      const response = JSON.parse(serialized) as OnboardBootstrapResponse;
      if (
        typeof response?.space?.id !== 'string'
        || typeof response.space.name !== 'string'
        || typeof response?.agent?.id !== 'string'
        || typeof response.agent.name !== 'string'
        || !AGENT_ACCESS_ROLES.includes(response?.grant?.role)
        || !Array.isArray(response.grant.scopes)
        || response.grant.scopes.some((scope) => typeof scope !== 'string')
        || typeof response?.installation?.code !== 'string'
        || typeof response.installation.installationId !== 'string'
        || typeof response.installation.expiresAt !== 'string'
        || Object.prototype.hasOwnProperty.call(response, 'apiKey')
      ) throw new Error('Invalid replay');
      return {
        space: { id: response.space.id, name: response.space.name },
        agent: { id: response.agent.id, name: response.agent.name },
        grant: { role: response.grant.role, scopes: [...response.grant.scopes] },
        installation: {
          code: response.installation.code,
          installationId: response.installation.installationId,
          expiresAt: response.installation.expiresAt,
        },
      };
    } catch {
      throw new BusinessException('RESOURCE_CONFLICT', 'Saved onboarding result is unavailable');
    }
  }

  private assertRecoveredReplay(
    response: OnboardBootstrapResponse,
    resources: BootstrapResources,
    role: AgentAccessRole,
    scopes: string[],
  ): void {
    if (
      response.space.id !== resources.ids.spaceId
      || response.agent.id !== resources.ids.agentId
      || response.grant.role !== role
      || response.grant.scopes.length !== scopes.length
      || response.grant.scopes.some((scope, index) => scope !== scopes[index])
      || response.installation.installationId !== resources.ids.pendingInstallationId
    ) {
      throw new BusinessException('RESOURCE_CONFLICT', 'Stale onboarding replay is inconsistent');
    }
  }

  private resourceIds(value: unknown): ResourceIds {
    const ids = value as Partial<ResourceIds> | null;
    if (
      !ids
      || typeof ids.spaceId !== 'string'
      || typeof ids.agentId !== 'string'
      || (ids.pendingInstallationId !== undefined && typeof ids.pendingInstallationId !== 'string')
      || (ids.pendingInstallationRotation !== undefined
        && (!Number.isSafeInteger(ids.pendingInstallationRotation) || ids.pendingInstallationRotation < 0))
    ) {
      throw new BusinessException('RESOURCE_CONFLICT', 'Onboarding resource recovery state is invalid');
    }
    return ids as ResourceIds;
  }

  private withoutPendingInstallation(ids: ResourceIds): ResourceIds {
    return { spaceId: ids.spaceId, agentId: ids.agentId };
  }

  private assertAuthorizedPlan(
    context: OnboardingPrincipal,
    plan: NormalizedServerPlan,
    suppliedPlanHash: string,
    canonicalPlanHash: string,
  ): void {
    const capabilities = [...context.requestedCapabilities].sort();
    if (
      suppliedPlanHash !== canonicalPlanHash
      || plan.packageVersion !== context.packageVersion
      || !isSupportedLocalSyncVersion(context.packageVersion)
      || !['full-onboarding', 'agent-connect'].includes(context.purpose)
      || capabilities.length !== REQUIRED_CAPABILITIES.length
      || capabilities.some((capability, index) => capability !== REQUIRED_CAPABILITIES[index])
    ) throw new BusinessException('ONBOARDING_PLAN_HASH_MISMATCH');
  }

  private sameRequest(
    record: BootstrapRecord,
    sessionId: string,
    idempotencyKeyHash: string,
    serverPlanHash: string,
  ): boolean {
    return record.deviceSessionId === sessionId
      && record.idempotencyKeyHash === idempotencyKeyHash
      && record.serverPlanHash === serverPlanHash;
  }

  private canTakeOver(record: BootstrapRecord): boolean {
    return record.status === 'failed'
      || (record.status === 'running'
        && (!record.leaseExpiresAt || record.leaseExpiresAt.getTime() <= Date.now()));
  }

  private runningFenceWhere(bootstrapId: string, fence: ExecutionFence) {
    return {
      id: bootstrapId,
      status: 'running',
      executionId: fence.executionId,
      generation: fence.generation,
    } as const;
  }

  private async findBootstrap(deviceSessionId: string): Promise<BootstrapRecord | null> {
    return this.prisma.onboardingBootstrap.findUnique({
      where: { deviceSessionId },
    }) as Promise<BootstrapRecord | null>;
  }

  private async currentRotation(context: OnboardingPrincipal): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await lockConnectionOwner(tx, context.userId);
      await assertCurrentOnboardingAuthorization(tx, context);
      return readPersonalKeyRotation(tx, context.userId);
    });
  }

  private async assertInstallationCurrent(context: OnboardingPrincipal, ids?: ResourceIds): Promise<void> {
    if ((ids?.pendingInstallationRotation ?? 0) !== await this.currentRotation(context)) {
      throw new BusinessException('AUTH_EXPIRED');
    }
  }

  private validateIdempotencyKey(value: unknown): string {
    if (typeof value !== 'string' || !IDEMPOTENCY_KEY.test(value)) {
      throw new BusinessException('ONBOARDING_IDEMPOTENCY_KEY_INVALID');
    }
    return value;
  }

  private publicApiUrl(): string {
    const configured = this.config.get<string>('PUBLIC_API_URL');
    if (configured) return configured.replace(/\/+$/, '');
    if (this.config.get<string>('NODE_ENV') === 'development') return 'http://localhost:3000/api';
    throw new InternalServerErrorException('PUBLIC_API_URL is required outside development');
  }

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private replayKey(bootstrapId: string, fence: ExecutionFence): string {
    return `onboarding:bootstrap-result:${bootstrapId}:${fence.generation}:${fence.executionId}`;
  }

  private newLease(): Date {
    return new Date(Date.now() + EXECUTION_LEASE_MS);
  }

  private hash(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private isUniqueConstraint(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error
      && (error as { code?: string }).code === 'P2002';
  }

  private retryable(message: string): BusinessException {
    return new BusinessException('RESOURCE_CONFLICT', message);
  }

  private pause(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }
}
