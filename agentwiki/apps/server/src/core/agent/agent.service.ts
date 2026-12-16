import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { CreateAgentDto, UpdateAgentDto } from '../dto/agent.dto';
import {
  AGENT_ACCESS_ROLES,
  folderScopesForAgentAccessRole,
  scopesForAgentGrant,
  type AgentAccessRole,
} from '@neomei/agentwiki-sync-protocol';
import type { SpaceRole } from '../authorization/authorization.service';
import { assertCurrentOnboardingAuthorization } from '../../onboard/onboarding-authorization';
import type { OnboardingPrincipal } from '../../onboard/onboarding-token.guard';
import { capAgentGrant, capAgentRole } from '../authorization/agent-owner-role';
import { BusinessException } from '../filters/business-error';
import { lockConnectionOwner, readPersonalKeyRotation } from '../user/personal-key-rotation';
import { UniHubQuotaService } from '../../billing/unihub-quota.service';

@Injectable()
export class AgentService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly quota?: UniHubQuotaService,
  ) {}

  async create(ownerId: string, dto: CreateAgentDto) {
    const id = dto.idempotencyKey ? deterministicAgentId(ownerId, dto.idempotencyKey) : undefined;
    const description = dto.description ?? undefined;
    if (this.quota) {
      const existingReplay = id ? await this.prisma.agent.findUnique({ where: { id } }) : null;
      if (!existingReplay) {
        await this.quota.assertCanCreateAgent(ownerId);
      }
    }
    const data = {
      ...(id ? { id } : {}),
      ownerId,
      name: dto.name,
      description,
    };
    try {
      return await this.prisma.$transaction(async (tx) => {
        const agent = await tx.agent.create({ data });
        await tx.agentAuditEvent.create({
          data: { agentId: agent.id, action: 'agent.create', outcome: 'success' },
        });
        return agent;
      });
    } catch (error) {
      if (!id || !(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
      const existing = await this.prisma.agent.findUnique({ where: { id } });
      if (!existing
        || existing.ownerId !== ownerId
        || existing.revokedAt
        || existing.name !== dto.name
        || (existing.description ?? undefined) !== description
        ) {
        throw new BadRequestException('Idempotency key was already used for a different Agent');
      }
      return existing;
    }
  }

  async list(ownerId: string, includeArchived = false) {
    const now = new Date();
    const agents = await this.prisma.agent.findMany({
      where: { ownerId, revokedAt: null, ...(!includeArchived ? { status: { not: 'archived' } } : {}) },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        grants: { include: { space: { select: { id: true, name: true } } } },
        _count: { select: { credentials: true, auditEvents: true } },
        credentials: {
          where: {
            OR: [
              { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
              this.previouslyUsableCredential(),
            ],
          },
          orderBy: { revokedAt: { sort: 'desc', nulls: 'first' } },
          take: 1,
          select: { revokedAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return agents.map(({ credentials, ...agent }) => ({
      ...agent,
      reconnectRequired: agent.status === 'active' && Boolean(credentials?.[0]?.revokedAt),
      credentialScope: 'agent' as const,
      grants: agent.grants.map((grant) => this.grantResponse(grant)),
    }));
  }

  async getOwned(ownerId: string, id: string, tx: Prisma.TransactionClient = this.prisma) {
    const agent = await tx.agent.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        grants: { include: { space: { select: { id: true, name: true } } } },
        _count: { select: { credentials: { where: this.previouslyUsableCredential() } } },
        credentials: {
          where: { revokedAt: null },
          select: {
            id: true, name: true, prefix: true,
            expiresAt: true, lastUsedAt: true, createdAt: true,
          },
        },
      },
    });
    if (!agent || agent.revokedAt) throw new NotFoundException('Agent not found');
    if (agent.ownerId !== ownerId) throw new ForbiddenException('You do not own this agent');
    const { _count, ...owned } = agent;
    const now = Date.now();
    return {
      ...owned,
      reconnectRequired: agent.status === 'active'
        && (_count?.credentials ?? 0) > 0
        && !owned.credentials.some(({ expiresAt }) => !expiresAt || expiresAt.getTime() > now),
      credentialScope: 'agent' as const,
      grants: (agent.grants ?? []).map((grant) => this.grantResponse(grant)),
      credentials: (agent.credentials ?? []).map((credential) => ({
        id: credential.id,
        name: credential.name,
        prefix: credential.prefix,
        credentialScope: 'agent' as const,
        expiresAt: credential.expiresAt,
        lastUsedAt: credential.lastUsedAt,
        createdAt: credential.createdAt,
      })),
    };
  }

  async update(ownerId: string, id: string, dto: UpdateAgentDto) {
    await this.getOwned(ownerId, id);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id" = ${ownerId} FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Agent" WHERE "id" = ${id} AND "ownerId" = ${ownerId} FOR UPDATE`);
      const current = await tx.agent.findFirst({ where: { id, ownerId, revokedAt: null }, select: { id: true, status: true } });
      if (!current) throw new NotFoundException('Agent not found');
      if (current.status === 'archived' && dto.status) throw new BadRequestException('Restore the archived Agent first');
      const agent = await tx.agent.update({ where: { id }, data: dto });
      await tx.agentAuditEvent.create({ data: { agentId: id, action: dto.status === 'paused' ? 'agent.pause' : 'agent.update', outcome: 'success' } });
      return agent;
    });
  }

  async setArchived(ownerId: string, id: string, archived: boolean) {
    await this.getOwned(ownerId, id);
    return this.prisma.$transaction(async (tx) => {
      // Same owner -> Agent order as authorization and revocation. Retain all
      // grants, credentials and audit history; active-only auth stops connections.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id" = ${ownerId} FOR UPDATE`);
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Agent" WHERE "id" = ${id} AND "ownerId" = ${ownerId} FOR UPDATE`);
      const current = await tx.agent.findFirst({ where: { id, ownerId, revokedAt: null }, select: { id: true, status: true } });
      if (!current) throw new NotFoundException('Agent not found');
      if (!archived && current.status !== 'archived') throw new BadRequestException('Agent is not archived');
      if (archived && current.status === 'archived') return current;
      const agent = await tx.agent.update({ where: { id }, data: { status: archived ? 'archived' : 'paused' } });
      await tx.agentAuditEvent.create({ data: { agentId: id, action: archived ? 'agent.archive' : 'agent.restore', outcome: 'success' } });
      return agent;
    });
  }

  async revoke(ownerId: string, id: string) {
    await this.getOwned(ownerId, id);
    await this.prisma.$transaction(async (tx) => {
      // Keep revocation in the same owner -> Agent -> Credential lock order as
      // live authorization checks. Reversing Agent/Credential can deadlock a
      // write that is concurrently proving its Credential is still valid.
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "User" WHERE "id" = ${ownerId} FOR UPDATE
      `);
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "Agent"
        WHERE "id" = ${id} AND "ownerId" = ${ownerId}
        FOR UPDATE
      `);
      const agent = await tx.agent.findFirst({
        where: { id, ownerId, revokedAt: null },
        select: { id: true },
      });
      if (!agent) throw new NotFoundException('Agent not found');

      const revokedAt = new Date();
      await tx.agentCredential.updateMany({
        where: { agentId: id, revokedAt: null },
        data: { revokedAt },
      });
      await tx.agent.update({
        where: { id },
        data: { status: 'revoked', revokedAt },
      });
    });
    await this.audit(id, 'agent.revoke', 'success');
    return { success: true };
  }

  async assertCanIssueConnection(
    ownerId: string,
    agentId: string,
    spaceId: string,
    _isSuperAdmin = false,
    requestedRole: AgentAccessRole = 'publisher',
    onboarding?: OnboardingPrincipal,
  ): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await lockConnectionOwner(tx, ownerId);
      if (onboarding) {
        if (onboarding.userId !== ownerId) throw new BusinessException('AUTH_DENIED');
        await assertCurrentOnboardingAuthorization(tx, onboarding);
      }
      const agent = await this.getOwned(ownerId, agentId, tx);
      if (agent.status !== 'active') throw new BadRequestException('Agent must be active');
      const space = await tx.space.findFirst({
        where: {
          id: spaceId,
          deletedAt: null,
          members: requestedRole === 'publisher'
            ? { some: { userId: ownerId, role: { in: ['owner', 'admin'] } } }
            : { some: { userId: ownerId } },
        },
        select: { id: true, members: { where: { userId: ownerId }, select: { role: true } } },
      });
      const memberRole = space?.members?.[0]?.role;
      if (!memberRole || !canDelegateAgentRole(memberRole, requestedRole)) {
        throw new ForbiddenException('You cannot authorize this Agent for the Space');
      }
      return readPersonalKeyRotation(tx, ownerId);
    });
  }

  async exchangeConnectionIntent(input: {
    ownerId: string;
    agentId: string;
    spaceId: string;
    role: AgentAccessRole;
    installationId: string;
    rawKey: string;
    personalKeyRotation?: number;
    expiresAt?: Date;
  }): Promise<{
    id: string;
    grantId: string;
    grantRole: AgentAccessRole;
    agentId: string;
    role: AgentAccessRole;
    scopes: string[];
    apiKey: string;
    credentialScope: 'agent';
  }> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAgentAuthorizationMutationRows(
        tx, input.ownerId, input.agentId, input.spaceId, true,
      );
      if ((input.personalKeyRotation ?? 0) !== await readPersonalKeyRotation(tx, input.ownerId)) {
        throw new BusinessException('LOCAL_SYNC_CODE_INVALID');
      }
      if (input.expiresAt && input.expiresAt.getTime() <= Date.now()) {
        throw new BusinessException('LOCAL_SYNC_CODE_EXPIRED');
      }
      const owner = await tx.user.findFirst({
        where: {
          id: input.ownerId,
          deletedAt: null,
          lockedAt: null,
        },
        select: { id: true, platformRole: true },
      });
      const agent = await tx.agent.findFirst({
        where: {
          id: input.agentId,
          ownerId: input.ownerId,
          status: 'active',
          revokedAt: null,
          owner: { deletedAt: null, lockedAt: null },
        },
        select: { id: true },
      });
      const space = await tx.space.findFirst({
        where: {
          id: input.spaceId,
          deletedAt: null,
          members: { some: { userId: input.ownerId } },
        },
        select: { id: true, members: { where: { userId: input.ownerId }, select: { role: true } } },
      });
      const memberRole = space?.members?.[0]?.role;
      if (!owner || !agent || !space || !memberRole || !canDelegateAgentRole(memberRole, input.role)) {
        throw new ForbiddenException('Connection authorization is no longer valid');
      }

      const keyHash = createHash('sha256').update(input.rawKey).digest('hex');
      const grantWhere = { agentId_spaceId: { agentId: input.agentId, spaceId: input.spaceId } };
      const grantSelect = { id: true, role: true, folderScopes: true } as const;
      const previousGrant = await tx.agentGrant.findUnique({ where: grantWhere, select: grantSelect });
      const roleUpdate = { role: input.role, folderScopes: folderScopesForAgentAccessRole(input.role) };
      // Reconnecting with the existing role preserves its grant and folder scopes.
      const existingAccess = previousGrant && capAgentGrant(previousGrant, memberRole);
      const reuseGrant = existingAccess?.role === input.role;
      const grant = reuseGrant ? existingAccess : await tx.agentGrant.upsert({
        where: grantWhere,
        create: { agentId: input.agentId, spaceId: input.spaceId, ...roleUpdate },
        update: roleUpdate,
        select: grantSelect,
      });
      const credential = await tx.agentCredential.upsert({
        where: { localSyncInstallationId: input.installationId },
        create: {
          agentId: input.agentId,
          name: 'AgentWiki connection',
          prefix: input.rawKey.slice(0, 12),
          keyHash,
          localSyncInstallationId: input.installationId,
        },
        update: {},
        select: {
          id: true,
          agentId: true,
          keyHash: true,
          revokedAt: true,
          expiresAt: true,
        },
      });
      if (
        credential.agentId !== input.agentId
        || credential.keyHash !== keyHash
        || credential.revokedAt
        || (credential.expiresAt && credential.expiresAt.getTime() <= Date.now())
      ) {
        throw new ForbiddenException('Connection credential is unavailable');
      }
      if (input.role === 'publisher' && !reuseGrant) {
        await tx.agent.update({
          where: { id: input.agentId },
          data: { approvalMode: 'scoped-auto-publish' },
        });
      }
      await tx.agentAuditEvent.create({
        data: {
          agentId: input.agentId,
          action: 'connection.authorize',
          outcome: 'success',
          resourceType: 'Space',
          resourceId: input.spaceId,
          metadata: {
            credentialId: credential.id,
            oldRole: previousGrant?.role ?? null,
            newRole: input.role,
          },
        },
      });
      return {
        id: credential.id,
        grantId: grant.id,
        grantRole: reuseGrant && previousGrant ? previousGrant.role : grant.role,
        agentId: credential.agentId,
        role: grant.role,
        scopes: scopesForAgentGrant(grant.role, grant.folderScopes),
        apiKey: input.rawKey,
        credentialScope: 'agent',
      };
    });
  }

  async assertConnectionReceipt(input: {
    ownerId: string;
    agentId: string;
    credentialId: string;
    grantId: string;
    grantRole?: AgentAccessRole;
    spaceId: string;
    role: AgentAccessRole;
  }): Promise<{ scopes: string[] }> {
    return this.prisma.$transaction(async (tx) => {
      await lockConnectionOwner(tx, input.ownerId);
      const grantRole = input.grantRole ?? input.role;
      const [credential, grant] = await Promise.all([
        tx.agentCredential.findFirst({
          where: {
            id: input.credentialId,
            agentId: input.agentId,
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            agent: {
              ownerId: input.ownerId,
              status: 'active',
              revokedAt: null,
              owner: { deletedAt: null, lockedAt: null },
            },
          },
          select: { id: true },
        }),
        tx.agentGrant.findFirst({
          where: {
            id: input.grantId,
            agentId: input.agentId,
            spaceId: input.spaceId,
            role: grantRole,
          },
          select: {
            id: true,
            role: true,
            folderScopes: true,
            space: { select: {
              deletedAt: true,
              members: { where: { userId: input.ownerId }, select: { role: true } },
            } },
          },
        }),
      ]);
      if (
        !credential
        || !grant
        || credential.id !== input.credentialId
        || grant.id !== input.grantId
        || grant.role !== grantRole
        || grant.space.deletedAt
      ) {
        throw new ForbiddenException('Connection credential is unavailable');
      }
      const effective = capAgentGrant(grant, grant.space.members[0]?.role);
      if (!effective || AGENT_ACCESS_ROLES.indexOf(effective.role) < AGENT_ACCESS_ROLES.indexOf(input.role)) {
        throw new ForbiddenException('Connection permission is no longer valid');
      }
      return { scopes: scopesForAgentGrant(input.role, effective.folderScopes) };
    });
  }

  async listCredentials(ownerId: string, agentId: string) {
    await this.getOwned(ownerId, agentId);
    const credentials = await this.prisma.agentCredential.findMany({
      where: { agentId, revokedAt: null },
      select: {
        id: true, name: true, prefix: true,
        expiresAt: true, lastUsedAt: true, createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return credentials.map((credential) => ({
      id: credential.id,
      name: credential.name,
      prefix: credential.prefix,
      credentialScope: 'agent' as const,
      expiresAt: credential.expiresAt,
      lastUsedAt: credential.lastUsedAt,
      createdAt: credential.createdAt,
    }));
  }

  async revokeCredential(ownerId: string, agentId: string, credentialId: string) {
    await this.getOwned(ownerId, agentId);
    const result = await this.prisma.agentCredential.updateMany({
      where: { id: credentialId, agentId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) throw new NotFoundException('Credential not found');
    await this.audit(agentId, 'credential.revoke', 'success', 'AgentCredential', credentialId);
    return { success: true };
  }

  async upsertGrant(ownerId: string, agentId: string, spaceId: string, role: AgentAccessRole) {
    return this.upsertGrantForSpace(ownerId, agentId, spaceId, role);
  }

  async upsertGrantForSpace(
    actorUserId: string,
    agentId: string,
    spaceId: string,
    role: AgentAccessRole,
    isSuperAdmin = false,
    actorSpaceRole?: SpaceRole,
  ) {
    await this.getOwned(actorUserId, agentId);
    return this.prisma.$transaction(async (tx) => {
      const agent = await this.assertGrantMutationAuthority(
        tx, actorUserId, agentId, spaceId, role, isSuperAdmin, actorSpaceRole,
      );
      const existingGrant = await tx.agentGrant.findUnique({
        where: { agentId_spaceId: { agentId, spaceId } },
        select: { id: true, role: true },
      });
      if (!existingGrant && agent.status !== 'active') {
        throw new BadRequestException('Agent must be active before it can join a space');
      }
      const grant = await tx.agentGrant.upsert({
        where: { agentId_spaceId: { agentId, spaceId } },
        create: {
          agentId, spaceId, role,
          folderScopes: folderScopesForAgentAccessRole(role),
        },
        update: { role, folderScopes: folderScopesForAgentAccessRole(role) },
        include: { space: { select: { id: true, name: true } } },
      });
      if (role === 'publisher') {
        await tx.agent.update({
          where: { id: agentId },
          data: { approvalMode: 'scoped-auto-publish' },
        });
      }
      await tx.agentAuditEvent.create({
        data: {
          agentId,
          action: 'grant.upsert',
          outcome: 'success',
          resourceType: 'Space',
          resourceId: spaceId,
          metadata: { oldRole: existingGrant?.role ?? null, newRole: role, spaceId },
        },
      });
      return { ...grant, scopes: scopesForAgentGrant(grant.role, grant.folderScopes) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async removeGrant(
    ownerId: string,
    agentId: string,
    spaceId: string,
    isSuperAdmin = false,
    actorSpaceRole?: SpaceRole,
  ) {
    await this.getOwned(ownerId, agentId);
    return this.prisma.$transaction(async (tx) => {
      await this.assertGrantMutationAuthority(
        tx, ownerId, agentId, spaceId, 'reader', isSuperAdmin, actorSpaceRole,
      );
      await tx.agentGrant.deleteMany({ where: { agentId, spaceId } });
      await tx.agentAuditEvent.create({
        data: {
          agentId,
          action: 'grant.remove',
          outcome: 'success',
          resourceType: 'Space',
          resourceId: spaceId,
        },
      });
      return { success: true as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async activity(ownerId: string, agentId: string, skip = 0, take = 50) {
    await this.getOwned(ownerId, agentId);
    const [data, total] = await Promise.all([
      this.prisma.agentAuditEvent.findMany({
        where: { agentId }, skip, take, orderBy: { createdAt: 'desc' },
      }),
      this.prisma.agentAuditEvent.count({ where: { agentId } }),
    ]);
    return { data, total, page: Math.floor(skip / take) + 1, limit: take };
  }

  recentMcpCalls(ownerId: string, agentId?: string, credentialId?: string) {
    if (agentId && !credentialId) {
      throw new ForbiddenException('Connection credential is unavailable');
    }
    return this.prisma.agentAuditEvent.findMany({
      where: {
        action: { contains: 'mcp', mode: 'insensitive' },
        agent: { ownerId },
        ...(agentId ? { agentId } : {}),
        ...(credentialId ? {
          metadata: { path: ['credentialId'], equals: credentialId },
        } : {}),
      },
      select: {
        id: true, action: true, outcome: true, resourceType: true,
        resourceId: true, createdAt: true,
        agent: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }

  async integrationAccess(ownerId: string, agentId?: string, credentialId?: string) {
    if (agentId) {
      if (!credentialId) throw new ForbiddenException('Connection credential is unavailable');
      await this.getOwned(ownerId, agentId);
    }
    const agents = await this.prisma.agent.findMany({
      where: {
        ownerId,
        revokedAt: null,
        ...(agentId ? { id: agentId } : {}),
      },
      select: {
        id: true,
        name: true,
        status: true,
        grants: {
          where: { space: { deletedAt: null } },
          select: {
            role: true, folderScopes: true,
            space: { select: {
              id: true,
              name: true,
              members: agentId ? { where: { userId: ownerId }, select: { role: true } } : false,
            } },
          },
          orderBy: { createdAt: 'asc' },
        },
        credentials: {
          where: {
            revokedAt: null,
            ...(credentialId ? { id: credentialId } : {}),
          },
          select: {
            id: true, name: true, prefix: true,
            expiresAt: true, lastUsedAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    const now = Date.now();
    return agents.map((agent) => ({
      ...agent,
      credentialScope: 'agent' as const,
      grants: agent.grants.flatMap(({ space: { members, ...space }, ...grant }) => {
        const effective = agentId ? capAgentGrant(grant, members?.[0]?.role) : grant;
        return effective ? [this.grantResponse({ ...effective, space })] : [];
      }),
      credentials: agent.credentials.map((credential) => ({
        id: credential.id,
        name: credential.name,
        prefix: credential.prefix,
        credentialScope: 'agent' as const,
        expiresAt: credential.expiresAt,
        lastUsedAt: credential.lastUsedAt,
        active: !credential.expiresAt || credential.expiresAt.getTime() > now,
      })),
    }));
  }

  private previouslyUsableCredential(): Prisma.AgentCredentialWhereInput {
    return {
      revokedAt: { not: null },
      OR: [{ expiresAt: null }, { expiresAt: { gt: this.prisma.agentCredential.fields.revokedAt } }],
    };
  }

  private async audit(
    agentId: string,
    action: string,
    outcome: string,
    resourceType?: string,
    resourceId?: string,
    metadata?: Record<string, unknown>,
  ) {
    await this.prisma.agentAuditEvent.create({
      data: { agentId, action, outcome, resourceType, resourceId, metadata: metadata as any },
    });
  }

  private grantResponse<T extends { role: AgentAccessRole; folderScopes: string[] }>(grant: T) {
    return {
      ...grant,
      scopes: scopesForAgentGrant(grant.role, grant.folderScopes),
    };
  }

  private async assertGrantMutationAuthority(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    agentId: string,
    spaceId: string,
    requestedRole: AgentAccessRole,
    _isSuperAdmin: boolean,
    actorSpaceRole?: SpaceRole,
  ): Promise<{ id: string; ownerId: string; status: string }> {
    await this.lockAgentAuthorizationMutationRows(tx, actorUserId, agentId, spaceId, true);
    const [agent, space] = await Promise.all([
      tx.agent.findFirst({
        where: {
          id: agentId,
          ownerId: actorUserId,
          revokedAt: null,
          owner: { deletedAt: null, lockedAt: null },
        },
        select: { id: true, ownerId: true, status: true },
      }),
      tx.space.findFirst({
        where: {
          id: spaceId,
          deletedAt: null,
          members: {
            some: {
              userId: actorUserId,
              ...(actorSpaceRole ? {} : { role: { in: ['owner', 'admin'] } }),
            },
          },
        },
        select: {
          id: true,
          members: { where: { userId: actorUserId }, select: { role: true } },
        },
      }),
    ]);
    if (!agent || !space) {
      throw new ForbiddenException('Grant mutation authorization is no longer valid');
    }
    const liveSpaceRole = (space as any).members?.[0]?.role as SpaceRole | undefined;
    const effectiveSpaceRole = liveSpaceRole ?? actorSpaceRole;
    if (effectiveSpaceRole && !canDelegateAgentRole(effectiveSpaceRole, requestedRole)) {
      throw new ForbiddenException('Agent role exceeds your Space permission');
    }
    return agent;
  }

  private async lockAgentAuthorizationMutationRows(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    agentId: string,
    spaceId: string,
    lockMembership: boolean,
  ): Promise<void> {
    // Match the live-write prefix before touching Space:
    // owner -> Agent -> Grant -> Space -> membership. A live structural writer
    // may insert AgentCredential -> Space advisory between Grant and Space, but
    // the shared owner/Agent prefix serializes these mutation paths first.
    await lockConnectionOwner(tx, actorUserId);
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "Agent"
      WHERE "id" = ${agentId} AND "ownerId" = ${actorUserId}
      FOR UPDATE
    `);
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "AgentGrant"
      WHERE "agentId" = ${agentId} AND "spaceId" = ${spaceId}
      FOR UPDATE
    `);
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "Space" WHERE "id" = ${spaceId} FOR UPDATE
    `);
    if (lockMembership) {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "SpaceMember"
        WHERE "userId" = ${actorUserId} AND "spaceId" = ${spaceId}
        FOR UPDATE
      `);
    }
  }

}

function deterministicAgentId(ownerId: string, idempotencyKey: string): string {
  return `agent_${createHash('sha256')
    .update(ownerId)
    .update('\0')
    .update(idempotencyKey)
    .digest('hex')
    .slice(0, 32)}`;
}

function canDelegateAgentRole(spaceRole: string, agentRole: AgentAccessRole): boolean {
  return capAgentRole(agentRole, spaceRole) === agentRole;
}
