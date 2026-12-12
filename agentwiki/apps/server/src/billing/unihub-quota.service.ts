import { Injectable, Optional } from '@nestjs/common';
import { Transform } from 'node:stream';
import { Prisma, SpaceAttachmentStatus } from '@prisma/client';
import { SeamlessUniHubClient } from '../core/auth/unihub/seamless-unihub-client';
import { UniHubSessionService } from '../core/auth/unihub/unihub-session.service';
import { BusinessException } from '../core/filters/business-error';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../database/redis.service';

export type PlanTier = 'free' | 'plus' | 'pro' | 'enterprise';

export interface AccountQuotaLimits {
  maxSpaces: number | null;
  maxPagesPerSpace: number | null;
  maxTotalPages: number | null;
  maxStorageMb: number | null;
  maxFileMb: number | null;
  maxBandwidthGb: number | null;
  maxAgents: number | null;
  historyDays: number | null;
}

export interface AccountQuotaUsage {
  spacesCount: number;
  totalPagesCount: number;
  storageBytes: number;
  storageMb: number;
  agentsCount: number;
  bandwidthUsedBytes: number;
  bandwidthUsedGb: number;
}

export interface AccountQuotaSummary {
  enforced: boolean;
  tier: PlanTier;
  tierName: string;
  seatCount: number;
  limits: AccountQuotaLimits;
  usage: AccountQuotaUsage;
}

export interface ActiveSubscriptionEntitlementSource {
  tierId?: string | null;
  tierRank?: number | null;
  seatCount?: number | null;
  name?: string | null;
  current?: boolean;
  periodEnd?: string | null;
  entitlementKeys?: unknown;
}

export interface BandwidthEvaluation {
  throttled: boolean;
  usedBytes: number;
  limitBytes: number | null;
  throttleBytesPerSec: number;
}

export interface HistoryRetentionWindow {
  cutoff: Date | null;
  historyDays: number | null;
  tier: PlanTier;
  tierName: string;
}

const MIB = 1024 * 1024;
const GIB = 1024 * 1024 * 1024;
const QUOTA_CACHE_TTL_MS = 60_000;
const PERSISTENT_QUOTA_PREFIX = 'unihub:quota:owner:';
const PERSISTENT_QUOTA_MAX_TTL_SECONDS = 31 * 24 * 60 * 60;
const PERSISTENT_QUOTA_MIN_TTL_SECONDS = 300;
const BANDWIDTH_KEY_PREFIX = 'unihub:bandwidth:';
const BANDWIDTH_WINDOW_TTL_SECONDS = 40 * 24 * 60 * 60;
export const BANDWIDTH_THROTTLE_BYTES_PER_SEC = 200 * 1024; // 200 KB/s soft throttle on overage

export function createSoftThrottleStream(bytesPerSecond: number): Transform {
  let pendingTimer: NodeJS.Timeout | null = null;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      this.push(chunk);
      const delayMs = Math.min(2000, Math.round((chunk.length / bytesPerSecond) * 1000));
      if (delayMs <= 1) {
        callback();
        return;
      }
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        callback();
      }, delayMs);
    },
    destroy(error, callback) {
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      callback(error);
    },
  });
}

export const TIER_DISPLAY_NAMES: Record<PlanTier, string> = {
  free: '免费体验版',
  plus: '天枢 Plus',
  pro: '天枢 Pro',
  enterprise: '企业协作版',
};

export const DEFAULT_TIER_LIMITS: Record<PlanTier, AccountQuotaLimits> = {
  free: {
    maxSpaces: 2,
    maxPagesPerSpace: 100,
    maxTotalPages: 200,
    maxStorageMb: 100,
    maxFileMb: 5,
    maxBandwidthGb: 1,
    maxAgents: 1,
    historyDays: 7,
  },
  plus: {
    maxSpaces: 8,
    maxPagesPerSpace: 1000,
    maxTotalPages: 4000,
    maxStorageMb: 1024,
    maxFileMb: 10,
    maxBandwidthGb: 10,
    maxAgents: 5,
    historyDays: 90,
  },
  pro: {
    maxSpaces: 30,
    maxPagesPerSpace: 5000,
    maxTotalPages: null,
    maxStorageMb: 5120,
    maxFileMb: 25,
    maxBandwidthGb: 30,
    maxAgents: 20,
    historyDays: null,
  },
  enterprise: {
    maxSpaces: null,
    maxPagesPerSpace: null,
    maxTotalPages: null,
    maxStorageMb: 10240,
    maxFileMb: 50,
    maxBandwidthGb: 50,
    maxAgents: null,
    historyDays: null,
  },
};

const UNLIMITED_LIMITS: AccountQuotaLimits = {
  maxSpaces: null,
  maxPagesPerSpace: null,
  maxTotalPages: null,
  maxStorageMb: null,
  maxFileMb: null,
  maxBandwidthGb: null,
  maxAgents: null,
  historyDays: null,
};

function parseQuotaNumeric(raw: string | undefined): number | null | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'unlimited' || trimmed === 'inf' || trimmed === 'none') return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return undefined;
}

export function inferTierFromTierId(tierId?: string | null): PlanTier {
  const value = String(tierId || '').trim().toLowerCase();
  if (!value) return 'free';
  if (value.startsWith('ent_') || value.includes('enterprise')) return 'enterprise';
  if (value.startsWith('pro_') || value === 'pro') return 'pro';
  if (value.startsWith('plus_') || value === 'plus') return 'plus';
  return 'free';
}

export function resolveQuotaFromSubscription(
  activeSub?: ActiveSubscriptionEntitlementSource | null,
): { tier: PlanTier; tierName: string; seatCount: number; limits: AccountQuotaLimits; periodEnd: string | null } {
  if (!activeSub) {
    return {
      tier: 'free',
      tierName: TIER_DISPLAY_NAMES.free,
      seatCount: 1,
      limits: { ...DEFAULT_TIER_LIMITS.free },
      periodEnd: null,
    };
  }

  const kv = new Map<string, string>();
  if (Array.isArray(activeSub.entitlementKeys)) {
    for (const entry of activeSub.entitlementKeys) {
      if (typeof entry !== 'string') continue;
      const idx = entry.indexOf('=');
      if (idx <= 0) continue;
      kv.set(entry.slice(0, idx).trim(), entry.slice(idx + 1).trim());
    }
  }

  const rawTier = kv.get('tier')?.toLowerCase();
  const tier: PlanTier =
    rawTier === 'free' || rawTier === 'plus' || rawTier === 'pro' || rawTier === 'enterprise'
      ? rawTier
      : inferTierFromTierId(activeSub.tierId);
  const seatCount = Math.max(1, Math.floor(Number(activeSub.seatCount) || 1));

  const base = { ...DEFAULT_TIER_LIMITS[tier] };
  const apply = (key: string, target: keyof AccountQuotaLimits, scaleBySeats = false) => {
    const parsed = parseQuotaNumeric(kv.get(key));
    if (parsed !== undefined) {
      base[target] = parsed === null ? null : (scaleBySeats ? parsed * seatCount : parsed);
    }
  };

  apply('quota:max_spaces', 'maxSpaces');
  apply('quota:max_pages_per_space', 'maxPagesPerSpace');
  apply('quota:max_total_pages', 'maxTotalPages');
  apply('quota:max_storage_mb', 'maxStorageMb');
  apply('quota:max_storage_mb_per_seat', 'maxStorageMb', true);
  apply('quota:max_file_mb', 'maxFileMb');
  apply('quota:max_bandwidth_gb', 'maxBandwidthGb');
  apply('quota:max_bandwidth_gb_per_seat', 'maxBandwidthGb', true);
  apply('quota:max_agents', 'maxAgents');
  apply('quota:history_days', 'historyDays');

  if (tier === 'enterprise' && !kv.has('quota:max_storage_mb') && !kv.has('quota:max_storage_mb_per_seat')) {
    base.maxStorageMb = (DEFAULT_TIER_LIMITS.enterprise.maxStorageMb ?? 10240) * seatCount;
  }
  if (tier === 'enterprise' && !kv.has('quota:max_bandwidth_gb') && !kv.has('quota:max_bandwidth_gb_per_seat')) {
    base.maxBandwidthGb = (DEFAULT_TIER_LIMITS.enterprise.maxBandwidthGb ?? 50) * seatCount;
  }

  const periodEnd = typeof activeSub.periodEnd === 'string' && Number.isFinite(Date.parse(activeSub.periodEnd))
    ? activeSub.periodEnd
    : null;

  return {
    tier,
    tierName: TIER_DISPLAY_NAMES[tier],
    seatCount,
    limits: base,
    periodEnd,
  };
}

interface ResolvedQuotaState {
  enforced: boolean;
  tier: PlanTier;
  tierName: string;
  seatCount: number;
  limits: AccountQuotaLimits;
  periodEnd: string | null;
  expiresAt: number;
}

interface PersistedQuotaSnapshot {
  tier: PlanTier;
  tierName: string;
  seatCount: number;
  limits: AccountQuotaLimits;
  periodEnd: string | null;
  syncedAt: number;
}

type DbClient = PrismaService | Prisma.TransactionClient;

function currentMonthBucket(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

@Injectable()
export class UniHubQuotaService {
  private readonly cache = new Map<string, ResolvedQuotaState>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: SeamlessUniHubClient,
    private readonly sessions: UniHubSessionService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  invalidateUser(userId: string) {
    this.cache.delete(userId);
  }

  private persistKey(userId: string): string {
    return `${PERSISTENT_QUOTA_PREFIX}${userId}`;
  }

  private bandwidthKey(ownerId: string, now = new Date()): string {
    return `${BANDWIDTH_KEY_PREFIX}${ownerId}:${currentMonthBucket(now)}`;
  }

  private async writePersistedQuota(userId: string, state: ResolvedQuotaState): Promise<void> {
    if (!this.redis) return;
    if (state.tier === 'free') {
      await this.redis.del(this.persistKey(userId));
      return;
    }
    const now = Date.now();
    let ttlSeconds = PERSISTENT_QUOTA_MAX_TTL_SECONDS;
    if (state.periodEnd) {
      const remainingSeconds = Math.ceil((Date.parse(state.periodEnd) - now) / 1000);
      if (remainingSeconds <= 0) {
        await this.redis.del(this.persistKey(userId));
        return;
      }
      ttlSeconds = Math.min(
        PERSISTENT_QUOTA_MAX_TTL_SECONDS,
        Math.max(PERSISTENT_QUOTA_MIN_TTL_SECONDS, remainingSeconds),
      );
    }
    const payload: PersistedQuotaSnapshot = {
      tier: state.tier,
      tierName: state.tierName,
      seatCount: state.seatCount,
      limits: state.limits,
      periodEnd: state.periodEnd,
      syncedAt: now,
    };
    await this.redis.set(this.persistKey(userId), JSON.stringify(payload), ttlSeconds);
  }

  private async readPersistedQuota(userId: string): Promise<ResolvedQuotaState | null> {
    if (!this.redis) return null;
    const raw = await this.redis.get(this.persistKey(userId));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as PersistedQuotaSnapshot;
      if (!parsed || !parsed.tier || !parsed.limits) return null;
      if (parsed.periodEnd && Date.parse(parsed.periodEnd) <= Date.now()) {
        void this.redis.del(this.persistKey(userId)).catch(() => undefined);
        return null;
      }
      const state: ResolvedQuotaState = {
        enforced: true,
        tier: parsed.tier,
        tierName: parsed.tierName || TIER_DISPLAY_NAMES[parsed.tier] || TIER_DISPLAY_NAMES.free,
        seatCount: Math.max(1, Number(parsed.seatCount) || 1),
        limits: parsed.limits,
        periodEnd: parsed.periodEnd ?? null,
        expiresAt: Date.now() + QUOTA_CACHE_TTL_MS,
      };
      this.cache.set(userId, state);
      return state;
    } catch {
      return null;
    }
  }

  primeFromActiveSubscriptions(
    userId: string,
    activeSubscriptions: ActiveSubscriptionEntitlementSource[],
    options: { persist?: boolean } = { persist: true },
  ): ResolvedQuotaState {
    if (!this.client.enabled) {
      return {
        enforced: false,
        tier: 'enterprise',
        tierName: '自托管模式',
        seatCount: 1,
        limits: { ...UNLIMITED_LIMITS },
        periodEnd: null,
        expiresAt: Date.now() + QUOTA_CACHE_TTL_MS,
      };
    }
    const primary = this.pickHighestSubscription(activeSubscriptions);
    const resolved = resolveQuotaFromSubscription(primary);
    const state: ResolvedQuotaState = {
      enforced: true,
      ...resolved,
      expiresAt: Date.now() + QUOTA_CACHE_TTL_MS,
    };
    this.cache.set(userId, state);
    if (options.persist !== false) {
      void this.writePersistedQuota(userId, state).catch(() => undefined);
    }
    return state;
  }

  private pickHighestSubscription(
    subscriptions: ActiveSubscriptionEntitlementSource[],
  ): ActiveSubscriptionEntitlementSource | null {
    const active = subscriptions.filter((sub) => sub && sub.current !== false);
    if (active.length === 0) return null;
    return active.sort((a, b) => Number(b.tierRank || 0) - Number(a.tierRank || 0))[0];
  }

  async resolveQuotaForUser(userId: string, unihubSid?: string): Promise<ResolvedQuotaState> {
    if (!this.client.enabled) {
      return {
        enforced: false,
        tier: 'enterprise',
        tierName: '自托管模式',
        seatCount: 1,
        limits: { ...UNLIMITED_LIMITS },
        periodEnd: null,
        expiresAt: Date.now() + QUOTA_CACHE_TTL_MS,
      };
    }

    const cached = this.cache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }

    try {
      const session = unihubSid
        ? await this.sessions.readSeamlessSession(unihubSid, userId)
        : (await this.sessions.readActiveSeamlessSessionForUser(userId))?.session ?? null;

      if (!session?.accessToken) {
        // Offline owner fallback: preserve valid paid tier persisted in Redis until periodEnd.
        const persisted = await this.readPersistedQuota(userId);
        if (persisted) return persisted;
        return this.primeFromActiveSubscriptions(userId, [], { persist: false });
      }

      const res = await this.client.request<{ appId?: string; memberships?: ActiveSubscriptionEntitlementSource[] }>(
        '/api/device/store',
        { method: 'GET', bearer: session.accessToken, timeoutMs: 5_000 },
      );

      if (res.status === 401) {
        const persisted = await this.readPersistedQuota(userId);
        if (persisted) return persisted;
        return this.primeFromActiveSubscriptions(userId, [], { persist: false });
      }
      const storeAppId = typeof res.data?.appId === 'string' ? res.data.appId.trim().toLowerCase() : '';
      if (!res.ok || !res.data || (storeAppId && storeAppId !== this.client.appId)) {
        if (cached) return cached;
        const persisted = await this.readPersistedQuota(userId);
        if (persisted) return persisted;
        return {
          enforced: false,
          tier: 'free',
          tierName: TIER_DISPLAY_NAMES.free,
          seatCount: 1,
          limits: { ...UNLIMITED_LIMITS },
          periodEnd: null,
          expiresAt: Date.now() + 10_000,
        };
      }

      const memberships = Array.isArray(res.data.memberships) ? res.data.memberships : [];
      return this.primeFromActiveSubscriptions(
        userId,
        memberships.filter((m) => m.current),
      );
    } catch {
      if (cached) return cached;
      const persisted = await this.readPersistedQuota(userId);
      if (persisted) return persisted;
      return {
        enforced: false,
        tier: 'free',
        tierName: TIER_DISPLAY_NAMES.free,
        seatCount: 1,
        limits: { ...UNLIMITED_LIMITS },
        periodEnd: null,
        expiresAt: Date.now() + 10_000,
      };
    }
  }

  async getMonthlyBandwidthBytes(ownerId: string): Promise<number> {
    if (!this.redis) return 0;
    const raw = await this.redis.get(this.bandwidthKey(ownerId));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  async recordAndEvaluateBandwidth(
    spaceId: string,
    bytes: bigint | number,
    actingUserId?: string,
  ): Promise<BandwidthEvaluation> {
    const safeBytes = Math.max(0, Number(bytes) || 0);
    if (!this.client.enabled || safeBytes === 0) {
      return {
        throttled: false,
        usedBytes: 0,
        limitBytes: null,
        throttleBytesPerSec: BANDWIDTH_THROTTLE_BYTES_PER_SEC,
      };
    }

    const ownerId = await this.resolveSpaceOwnerId(spaceId, actingUserId);
    if (!ownerId) {
      return {
        throttled: false,
        usedBytes: 0,
        limitBytes: null,
        throttleBytesPerSec: BANDWIDTH_THROTTLE_BYTES_PER_SEC,
      };
    }

    const state = await this.resolveQuotaForUser(ownerId);
    const limitBytes = state.enforced && state.limits.maxBandwidthGb !== null
      ? state.limits.maxBandwidthGb * GIB
      : null;

    const usedBytes = this.redis
      ? (await this.redis.incrementByWithWindow(
          this.bandwidthKey(ownerId),
          safeBytes,
          BANDWIDTH_WINDOW_TTL_SECONDS,
        )) ?? safeBytes
      : safeBytes;

    return {
      throttled: limitBytes !== null && usedBytes > limitBytes,
      usedBytes,
      limitBytes,
      throttleBytesPerSec: BANDWIDTH_THROTTLE_BYTES_PER_SEC,
    };
  }

  async getHistoryCutoffDate(
    spaceId: string,
    actingUserId?: string,
  ): Promise<HistoryRetentionWindow> {
    if (!this.client.enabled) {
      return {
        cutoff: null,
        historyDays: null,
        tier: 'enterprise',
        tierName: '自托管模式',
      };
    }
    const ownerId = await this.resolveSpaceOwnerId(spaceId, actingUserId);
    if (!ownerId) {
      return {
        cutoff: null,
        historyDays: null,
        tier: 'free',
        tierName: TIER_DISPLAY_NAMES.free,
      };
    }
    const state = await this.resolveQuotaForUser(ownerId);
    if (!state.enforced || state.limits.historyDays === null) {
      return {
        cutoff: null,
        historyDays: null,
        tier: state.tier,
        tierName: state.tierName,
      };
    }
    return {
      cutoff: new Date(Date.now() - state.limits.historyDays * 24 * 60 * 60 * 1000),
      historyDays: state.limits.historyDays,
      tier: state.tier,
      tierName: state.tierName,
    };
  }

  async getOwnerUsage(userId: string): Promise<AccountQuotaUsage> {
    const ownedSpaceRows = await this.prisma.spaceMember.findMany({
      where: { userId, role: 'owner', space: { deletedAt: null } },
      select: { spaceId: true },
    });
    const ownedSpaceIds = ownedSpaceRows.map((row) => row.spaceId);

    const [totalPagesCount, storageAgg, agentsCount, bandwidthUsedBytes] = await Promise.all([
      ownedSpaceIds.length > 0
        ? this.prisma.page.count({
            where: { spaceId: { in: ownedSpaceIds }, deletedAt: null },
          })
        : Promise.resolve(0),
      ownedSpaceIds.length > 0
        ? this.prisma.spaceAttachment.aggregate({
            where: { spaceId: { in: ownedSpaceIds }, status: SpaceAttachmentStatus.active },
            _sum: { sizeBytes: true },
          })
        : Promise.resolve({ _sum: { sizeBytes: 0n } }),
      this.prisma.agent.count({
        where: { ownerId: userId, revokedAt: null, status: { not: 'archived' } },
      }),
      this.getMonthlyBandwidthBytes(userId),
    ]);

    const storageBytes = Number(storageAgg._sum.sizeBytes ?? 0n);
    return {
      spacesCount: ownedSpaceIds.length,
      totalPagesCount,
      storageBytes,
      storageMb: Number((storageBytes / MIB).toFixed(2)),
      agentsCount,
      bandwidthUsedBytes,
      bandwidthUsedGb: Number((bandwidthUsedBytes / GIB).toFixed(3)),
    };
  }

  async getQuotaSummary(
    userId: string,
    unihubSid?: string,
    preResolved?: ResolvedQuotaState,
  ): Promise<AccountQuotaSummary> {
    const state = preResolved ?? (await this.resolveQuotaForUser(userId, unihubSid));
    const usage = await this.getOwnerUsage(userId);
    return {
      enforced: state.enforced,
      tier: state.tier,
      tierName: state.tierName,
      seatCount: state.seatCount,
      limits: state.limits,
      usage,
    };
  }

  private async resolveSpaceOwnerId(
    spaceId: string,
    fallbackUserId?: string,
    db: DbClient = this.prisma,
  ): Promise<string | null> {
    const owner = await db.spaceMember.findFirst({
      where: { spaceId, role: 'owner' },
      orderBy: { createdAt: 'asc' },
      select: { userId: true },
    });
    return owner?.userId ?? fallbackUserId ?? null;
  }

  async assertCanCreateSpace(
    userId: string,
    unihubSid?: string,
    db: DbClient = this.prisma,
  ): Promise<void> {
    if (!this.client.enabled) return;
    const state = await this.resolveQuotaForUser(userId, unihubSid);
    if (!state.enforced || state.limits.maxSpaces === null) return;

    const currentSpaces = await db.spaceMember.count({
      where: { userId, role: 'owner', space: { deletedAt: null } },
    });
    if (currentSpaces >= state.limits.maxSpaces) {
      throw new BusinessException(
        'QUOTA_SPACE_LIMIT_EXCEEDED',
        `当前方案（${state.tierName}）最多可创建 ${state.limits.maxSpaces} 个 Space（当前已有 ${currentSpaces} 个），请升级套餐后继续创建`,
        {
          tier: state.tier,
          tierName: state.tierName,
          resource: 'spaces',
          current: currentSpaces,
          limit: state.limits.maxSpaces,
          upgradeRequired: true,
        },
      );
    }
  }

  async assertCanCreatePages(
    spaceId: string,
    deltaCount = 1,
    actingUserId?: string,
    db: DbClient = this.prisma,
  ): Promise<void> {
    if (!this.client.enabled || deltaCount <= 0) return;
    const ownerId = await this.resolveSpaceOwnerId(spaceId, actingUserId, db);
    if (!ownerId) return;

    const state = await this.resolveQuotaForUser(ownerId);
    if (!state.enforced) return;

    if (state.limits.maxPagesPerSpace !== null) {
      const spacePages = await db.page.count({
        where: { spaceId, deletedAt: null },
      });
      if (spacePages + deltaCount > state.limits.maxPagesPerSpace) {
        throw new BusinessException(
          'QUOTA_PAGE_LIMIT_EXCEEDED',
          `当前方案（${state.tierName}）单个 Space 最多支持 ${state.limits.maxPagesPerSpace} 篇文章（当前已有 ${spacePages} 篇），请升级套餐或清理后继续`,
          {
            tier: state.tier,
            tierName: state.tierName,
            resource: 'pages_per_space',
            current: spacePages,
            requested: deltaCount,
            limit: state.limits.maxPagesPerSpace,
            upgradeRequired: true,
          },
        );
      }
    }

    if (state.limits.maxTotalPages !== null) {
      const ownedSpaceRows = await db.spaceMember.findMany({
        where: { userId: ownerId, role: 'owner', space: { deletedAt: null } },
        select: { spaceId: true },
      });
      const ownedSpaceIds = ownedSpaceRows.map((row) => row.spaceId);
      const totalPages = ownedSpaceIds.length > 0
        ? await db.page.count({
            where: { spaceId: { in: ownedSpaceIds }, deletedAt: null },
          })
        : 0;
      if (totalPages + deltaCount > state.limits.maxTotalPages) {
        throw new BusinessException(
          'QUOTA_PAGE_LIMIT_EXCEEDED',
          `当前方案（${state.tierName}）总计最多支持 ${state.limits.maxTotalPages} 篇文章（当前已有 ${totalPages} 篇），请升级套餐后继续`,
          {
            tier: state.tier,
            tierName: state.tierName,
            resource: 'total_pages',
            current: totalPages,
            requested: deltaCount,
            limit: state.limits.maxTotalPages,
            upgradeRequired: true,
          },
        );
      }
    }
  }

  async assertCanCreateAgent(
    ownerId: string,
    unihubSid?: string,
    db: DbClient = this.prisma,
  ): Promise<void> {
    if (!this.client.enabled) return;
    const state = await this.resolveQuotaForUser(ownerId, unihubSid);
    if (!state.enforced || state.limits.maxAgents === null) return;

    const currentAgents = await db.agent.count({
      where: { ownerId, revokedAt: null, status: { not: 'archived' } },
    });
    if (currentAgents >= state.limits.maxAgents) {
      throw new BusinessException(
        'QUOTA_AGENT_LIMIT_EXCEEDED',
        `当前方案（${state.tierName}）最多支持创建 ${state.limits.maxAgents} 个 Agent 凭据（当前已有 ${currentAgents} 个），请升级套餐后继续`,
        {
          tier: state.tier,
          tierName: state.tierName,
          resource: 'agents',
          current: currentAgents,
          limit: state.limits.maxAgents,
          upgradeRequired: true,
        },
      );
    }
  }

  async assertFileSizeWithinLimit(
    spaceId: string,
    fileSizeBytes: bigint | number,
    actingUserId?: string,
    db: DbClient = this.prisma,
  ): Promise<void> {
    if (!this.client.enabled) return;
    const ownerId = await this.resolveSpaceOwnerId(spaceId, actingUserId, db);
    if (!ownerId) return;

    const state = await this.resolveQuotaForUser(ownerId);
    if (!state.enforced || state.limits.maxFileMb === null) return;

    const size = BigInt(fileSizeBytes);
    const maxFileBytes = BigInt(state.limits.maxFileMb) * BigInt(MIB);
    if (size > maxFileBytes) {
      throw new BusinessException(
        'QUOTA_FILE_SIZE_EXCEEDED',
        `当前方案（${state.tierName}）单个附件最大支持 ${state.limits.maxFileMb} MB，请升级套餐或压缩文件后上传`,
        {
          tier: state.tier,
          tierName: state.tierName,
          resource: 'file_size_mb',
          currentBytes: Number(size),
          limitMb: state.limits.maxFileMb,
          upgradeRequired: true,
        },
      );
    }
  }

  async assertCanUploadAttachmentChange(
    spaceId: string,
    fileSizeBytes: bigint | number,
    storageDeltaBytes: bigint | number,
    actingUserId?: string,
    db: DbClient = this.prisma,
  ): Promise<void> {
    if (!this.client.enabled) return;
    const ownerId = await this.resolveSpaceOwnerId(spaceId, actingUserId, db);
    if (!ownerId) return;

    const state = await this.resolveQuotaForUser(ownerId);
    if (!state.enforced) return;

    const size = BigInt(fileSizeBytes);
    if (state.limits.maxFileMb !== null) {
      const maxFileBytes = BigInt(state.limits.maxFileMb) * BigInt(MIB);
      if (size > maxFileBytes) {
        throw new BusinessException(
          'QUOTA_FILE_SIZE_EXCEEDED',
          `当前方案（${state.tierName}）单个附件最大支持 ${state.limits.maxFileMb} MB，请升级套餐或压缩文件后上传`,
          {
            tier: state.tier,
            tierName: state.tierName,
            resource: 'file_size_mb',
            currentBytes: Number(size),
            limitMb: state.limits.maxFileMb,
            upgradeRequired: true,
          },
        );
      }
    }

    const delta = BigInt(storageDeltaBytes);
    if (delta > 0n && state.limits.maxStorageMb !== null) {
      const ownedSpaceRows = await db.spaceMember.findMany({
        where: { userId: ownerId, role: 'owner', space: { deletedAt: null } },
        select: { spaceId: true },
      });
      const ownedSpaceIds = ownedSpaceRows.map((row) => row.spaceId);
      const storageAgg = ownedSpaceIds.length > 0
        ? await db.spaceAttachment.aggregate({
            where: { spaceId: { in: ownedSpaceIds }, status: SpaceAttachmentStatus.active },
            _sum: { sizeBytes: true },
          })
        : { _sum: { sizeBytes: 0n } };
      const usedBytes = storageAgg._sum.sizeBytes ?? 0n;
      const limitBytes = BigInt(state.limits.maxStorageMb) * BigInt(MIB);
      if (usedBytes + delta > limitBytes) {
        const usedMb = Number((Number(usedBytes) / MIB).toFixed(2));
        throw new BusinessException(
          'QUOTA_STORAGE_LIMIT_EXCEEDED',
          `当前方案（${state.tierName}）附件总存储上限为 ${state.limits.maxStorageMb} MB（已用 ${usedMb} MB），请升级套餐或清理附件后上传`,
          {
            tier: state.tier,
            tierName: state.tierName,
            resource: 'storage_mb',
            currentMb: usedMb,
            limitMb: state.limits.maxStorageMb,
            upgradeRequired: true,
          },
        );
      }
    }
  }

  async assertCanUploadAttachment(
    spaceId: string,
    fileSizeBytes: bigint | number,
    actingUserId?: string,
    db: DbClient = this.prisma,
  ): Promise<void> {
    await this.assertCanUploadAttachments(spaceId, [BigInt(fileSizeBytes)], actingUserId, db);
  }

  async assertCanUploadAttachments(
    spaceId: string,
    fileSizes: Array<bigint | number>,
    actingUserId?: string,
    db: DbClient = this.prisma,
  ): Promise<void> {
    if (!this.client.enabled || fileSizes.length === 0) return;
    const ownerId = await this.resolveSpaceOwnerId(spaceId, actingUserId, db);
    if (!ownerId) return;

    const state = await this.resolveQuotaForUser(ownerId);
    if (!state.enforced) return;

    const normalized = fileSizes.map((size) => BigInt(size));
    if (state.limits.maxFileMb !== null) {
      const maxFileBytes = BigInt(state.limits.maxFileMb) * BigInt(MIB);
      const oversized = normalized.find((size) => size > maxFileBytes);
      if (oversized !== undefined) {
        throw new BusinessException(
          'QUOTA_FILE_SIZE_EXCEEDED',
          `当前方案（${state.tierName}）单个附件最大支持 ${state.limits.maxFileMb} MB，请升级套餐或压缩文件后上传`,
          {
            tier: state.tier,
            tierName: state.tierName,
            resource: 'file_size_mb',
            currentBytes: Number(oversized),
            limitMb: state.limits.maxFileMb,
            upgradeRequired: true,
          },
        );
      }
    }

    if (state.limits.maxStorageMb !== null) {
      const totalAdding = normalized.reduce((acc, size) => acc + size, 0n);
      const ownedSpaceRows = await db.spaceMember.findMany({
        where: { userId: ownerId, role: 'owner', space: { deletedAt: null } },
        select: { spaceId: true },
      });
      const ownedSpaceIds = ownedSpaceRows.map((row) => row.spaceId);
      const storageAgg = ownedSpaceIds.length > 0
        ? await db.spaceAttachment.aggregate({
            where: { spaceId: { in: ownedSpaceIds }, status: SpaceAttachmentStatus.active },
            _sum: { sizeBytes: true },
          })
        : { _sum: { sizeBytes: 0n } };
      const usedBytes = storageAgg._sum.sizeBytes ?? 0n;
      const limitBytes = BigInt(state.limits.maxStorageMb) * BigInt(MIB);
      if (usedBytes + totalAdding > limitBytes) {
        const usedMb = Number((Number(usedBytes) / MIB).toFixed(2));
        throw new BusinessException(
          'QUOTA_STORAGE_LIMIT_EXCEEDED',
          `当前方案（${state.tierName}）附件总存储上限为 ${state.limits.maxStorageMb} MB（已用 ${usedMb} MB），请升级套餐或清理附件后上传`,
          {
            tier: state.tier,
            tierName: state.tierName,
            resource: 'storage_mb',
            currentMb: usedMb,
            limitMb: state.limits.maxStorageMb,
            upgradeRequired: true,
          },
        );
      }
    }
  }
}
