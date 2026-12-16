import { BusinessException } from '../core/filters/business-error';
import {
  DEFAULT_TIER_LIMITS,
  UniHubQuotaService,
  resolveQuotaFromSubscription,
} from './unihub-quota.service';

function makeMocks(overrides: {
  enabled?: boolean;
  accessToken?: string | null;
  storeResponse?: { ok: boolean; status: number; data: any };
  spacesCount?: number;
  spacePagesCount?: number;
  totalPagesCount?: number;
  storageBytes?: bigint;
  agentsCount?: number;
} = {}) {
  const {
    enabled = true,
    accessToken = 'uh_bearer_1',
    storeResponse = { ok: true, status: 200, data: { memberships: [] } },
    spacesCount = 0,
    spacePagesCount = 0,
    totalPagesCount = 0,
    storageBytes = 0n,
    agentsCount = 0,
  } = overrides;

  const prisma: any = {
    spaceMember: {
      count: jest.fn(async () => spacesCount),
      findFirst: jest.fn(async () => ({ userId: 'owner-1' })),
      findMany: jest.fn(async () => Array.from({ length: Math.max(1, spacesCount) }, (_, i) => ({ spaceId: `space-${i + 1}` }))),
    },
    page: {
      count: jest.fn(async (args: any) => (args?.where?.spaceId?.in ? totalPagesCount : spacePagesCount)),
    },
    spaceAttachment: {
      aggregate: jest.fn(async () => ({ _sum: { sizeBytes: storageBytes } })),
    },
    agent: {
      count: jest.fn(async () => agentsCount),
    },
  };

  const client: any = {
    enabled,
    request: jest.fn(async () => storeResponse),
  };

  const sessions: any = {
    readSeamlessSession: jest.fn(async () => (accessToken ? { accessToken } : null)),
    readActiveSeamlessSessionForUser: jest.fn(async () => (accessToken ? { session: { accessToken } } : null)),
  };

  const service = new UniHubQuotaService(prisma, client, sessions);
  return { service, prisma, client, sessions };
}

describe('UniHubQuotaService', () => {
  it('parses entitlementKeys for Plus, Pro, and seat-scaled Enterprise plans', () => {
    const plus = resolveQuotaFromSubscription({
      tierId: 'plus_monthly',
      seatCount: 1,
      entitlementKeys: [
        'tier=plus',
        'quota:max_spaces=8',
        'quota:max_pages_per_space=1000',
        'quota:max_total_pages=4000',
        'quota:max_storage_mb=1024',
        'quota:max_file_mb=10',
        'quota:max_bandwidth_gb=10',
        'quota:max_agents=5',
        'quota:history_days=90',
      ],
    });
    expect(plus.tier).toBe('plus');
    expect(plus.limits).toEqual(DEFAULT_TIER_LIMITS.plus);

    const ent = resolveQuotaFromSubscription({
      tierId: 'ent_seat_monthly',
      seatCount: 3,
      entitlementKeys: [
        'tier=enterprise',
        'quota:max_spaces=unlimited',
        'quota:max_pages_per_space=unlimited',
        'quota:max_total_pages=unlimited',
        'quota:max_storage_mb_per_seat=10240',
        'quota:max_file_mb=50',
        'quota:max_bandwidth_gb_per_seat=50',
        'quota:max_agents=unlimited',
        'quota:history_days=unlimited',
      ],
    });
    expect(ent.tier).toBe('enterprise');
    expect(ent.limits.maxSpaces).toBeNull();
    expect(ent.limits.maxStorageMb).toBe(30720);
    expect(ent.limits.maxBandwidthGb).toBe(150);

    // Legacy subscription without entitlementKeys falls back cleanly by tierId
    const legacyPro = resolveQuotaFromSubscription({ tierId: 'pro_yearly', entitlementKeys: [] });
    expect(legacyPro.tier).toBe('pro');
    expect(legacyPro.limits).toEqual(DEFAULT_TIER_LIMITS.pro);
  });

  it('enforces Free space, page, agent, file size, and storage quotas', async () => {
    const spaceHit = makeMocks({ spacesCount: 2 });
    await expect(spaceHit.service.assertCanCreateSpace('owner-1')).rejects.toMatchObject({
      businessCode: 'QUOTA_SPACE_LIMIT_EXCEEDED',
    });

    const pageHit = makeMocks({ spacePagesCount: 100, totalPagesCount: 100 });
    await expect(pageHit.service.assertCanCreatePages('space-1', 1, 'owner-1')).rejects.toMatchObject({
      businessCode: 'QUOTA_PAGE_LIMIT_EXCEEDED',
    });

    const totalPageHit = makeMocks({ spacePagesCount: 50, totalPagesCount: 200 });
    await expect(totalPageHit.service.assertCanCreatePages('space-1', 1, 'owner-1')).rejects.toMatchObject({
      businessCode: 'QUOTA_PAGE_LIMIT_EXCEEDED',
    });

    const agentHit = makeMocks({ agentsCount: 1 });
    await expect(agentHit.service.assertCanCreateAgent('owner-1')).rejects.toMatchObject({
      businessCode: 'QUOTA_AGENT_LIMIT_EXCEEDED',
    });

    const fileTooBig = makeMocks({ storageBytes: 0n });
    await expect(fileTooBig.service.assertCanUploadAttachment('space-1', 6 * 1024 * 1024, 'owner-1')).rejects.toMatchObject({
      businessCode: 'QUOTA_FILE_SIZE_EXCEEDED',
    });

    const storageFull = makeMocks({ storageBytes: BigInt(99 * 1024 * 1024) });
    await expect(storageFull.service.assertCanUploadAttachment('space-1', 2 * 1024 * 1024, 'owner-1')).rejects.toMatchObject({
      businessCode: 'QUOTA_STORAGE_LIMIT_EXCEEDED',
    });
  });

  it('allows higher usage for active Plus/Pro subscribers and bypasses when seamless is disabled', async () => {
    const plusMock = makeMocks({
      spacesCount: 5,
      spacePagesCount: 400,
      totalPagesCount: 1200,
      agentsCount: 3,
      storageBytes: BigInt(500 * 1024 * 1024),
      storeResponse: {
        ok: true,
        status: 200,
        data: {
          memberships: [
            {
              tierId: 'plus_monthly',
              tierRank: 40,
              current: true,
              entitlementKeys: [
                'tier=plus',
                'quota:max_spaces=8',
                'quota:max_pages_per_space=1000',
                'quota:max_total_pages=4000',
                'quota:max_storage_mb=1024',
                'quota:max_file_mb=10',
                'quota:max_agents=5',
              ],
            },
          ],
        },
      },
    });

    await expect(plusMock.service.assertCanCreateSpace('owner-1')).resolves.toBeUndefined();
    await expect(plusMock.service.assertCanCreatePages('space-1', 1, 'owner-1')).resolves.toBeUndefined();
    await expect(plusMock.service.assertCanCreateAgent('owner-1')).resolves.toBeUndefined();
    await expect(plusMock.service.assertCanUploadAttachment('space-1', 8 * 1024 * 1024, 'owner-1')).resolves.toBeUndefined();

    // Disabled seamless mode never blocks self-hosted deployments
    const selfHosted = makeMocks({ enabled: false, spacesCount: 99 });
    await expect(selfHosted.service.assertCanCreateSpace('owner-1')).resolves.toBeUndefined();
  });

  it('fails open on transient UniHub 5xx when no cache exists', async () => {
    const flaky = makeMocks({
      spacesCount: 5,
      storeResponse: { ok: false, status: 503, data: null },
    });
    await expect(flaky.service.assertCanCreateSpace('owner-1')).resolves.toBeUndefined();
  });

  it('persists active paid entitlements in Redis for offline Space Owners until periodEnd', async () => {
    const store = new Map<string, string>();
    const redis: any = {
      get: jest.fn(async (k: string) => store.get(k) ?? null),
      set: jest.fn(async (k: string, v: string) => { store.set(k, v); }),
      del: jest.fn(async (k: string) => { store.delete(k); }),
      incrementByWithWindow: jest.fn(async (k: string, delta: number) => {
        const next = Number(store.get(k) || '0') + delta;
        store.set(k, String(next));
        return next;
      }),
    };

    const { prisma, client } = makeMocks({ enabled: true, spacesCount: 5 });
    const offlineSessions: any = {
      readSeamlessSession: jest.fn(async () => null),
      readActiveSeamlessSessionForUser: jest.fn(async () => null),
    };
    const svc = new UniHubQuotaService(prisma, client, offlineSessions, redis);

    // Prime paid Plus subscription with future periodEnd
    svc.primeFromActiveSubscriptions('owner-1', [
      {
        tierId: 'plus_monthly',
        tierRank: 40,
        current: true,
        periodEnd: new Date(Date.now() + 10 * 86_400_000).toISOString(),
        entitlementKeys: ['tier=plus', 'quota:max_spaces=8', 'quota:history_days=90', 'quota:max_bandwidth_gb=10'],
      },
    ]);
    await new Promise((r) => setImmediate(r));

    // Clear in-memory cache to simulate process restart / offline owner
    svc.invalidateUser('owner-1');
    await expect(svc.assertCanCreateSpace('owner-1')).resolves.toBeUndefined();

    // History window honors persisted Plus 90-day cutoff
    const retention = await svc.getHistoryCutoffDate('space-1');
    expect(retention.historyDays).toBe(90);
    expect(retention.cutoff).toBeInstanceOf(Date);

    // Bandwidth tracks cumulative monthly bytes and triggers soft throttle above 10 GB
    const under = await svc.recordAndEvaluateBandwidth('space-1', 1024 * 1024);
    expect(under.throttled).toBe(false);
    const over = await svc.recordAndEvaluateBandwidth('space-1', 11 * 1024 * 1024 * 1024);
    expect(over.throttled).toBe(true);
    expect(over.throttleBytesPerSec).toBe(200 * 1024);

    // Expired persisted snapshot falls back to Free (blocks 5th space)
    store.set(
      'unihub:quota:owner:owner-1',
      JSON.stringify({
        tier: 'plus',
        tierName: '天枢 Plus',
        seatCount: 1,
        limits: DEFAULT_TIER_LIMITS.plus,
        periodEnd: new Date(Date.now() - 1000).toISOString(),
        syncedAt: Date.now() - 10000,
      }),
    );
    svc.invalidateUser('owner-1');
    await expect(svc.assertCanCreateSpace('owner-1')).rejects.toMatchObject({
      businessCode: 'QUOTA_SPACE_LIMIT_EXCEEDED',
    });
  });

  it('validates batch attachment imports against single-file and cumulative storage limits', async () => {
    const batchOver = makeMocks({ storageBytes: BigInt(95 * 1024 * 1024) });
    await expect(
      batchOver.service.assertCanUploadAttachments('space-1', [BigInt(3 * 1024 * 1024), BigInt(3 * 1024 * 1024)], 'owner-1'),
    ).rejects.toMatchObject({
      businessCode: 'QUOTA_STORAGE_LIMIT_EXCEEDED',
    });
  });

  it('enforces single-file and delta storage limits for Sync v3 attachment uploads and updates', async () => {
    const nearFull = makeMocks({ storageBytes: BigInt(100 * 1024 * 1024) }); // Free limit = 100 MB, maxFile = 5 MB
    // Oversized single file rejected early during blob chunk upload
    await expect(
      nearFull.service.assertFileSizeWithinLimit('space-1', BigInt(6 * 1024 * 1024), 'owner-1'),
    ).rejects.toMatchObject({
      businessCode: 'QUOTA_FILE_SIZE_EXCEEDED',
    });
    await expect(
      nearFull.service.assertFileSizeWithinLimit('space-1', BigInt(2 * 1024 * 1024), 'owner-1'),
    ).resolves.toBeUndefined();

    // In-place replacement with zero net growth is allowed even at 100% storage
    await expect(
      nearFull.service.assertCanUploadAttachmentChange('space-1', BigInt(2 * 1024 * 1024), 0n, 'owner-1'),
    ).resolves.toBeUndefined();

    // Net growth past 100 MB is blocked
    await expect(
      nearFull.service.assertCanUploadAttachmentChange('space-1', BigInt(2 * 1024 * 1024), BigInt(1024), 'owner-1'),
    ).rejects.toMatchObject({
      businessCode: 'QUOTA_STORAGE_LIMIT_EXCEEDED',
    });
  });

  it('uses transactional db client when enforcing space and agent limits during onboarding bootstrap', async () => {
    const { service } = makeMocks({ spacesCount: 0, agentsCount: 0 });
    const tx: any = {
      spaceMember: { count: jest.fn(async () => 2) },
      agent: { count: jest.fn(async () => 1) },
    };

    await expect(service.assertCanCreateSpace('owner-1', undefined, tx)).rejects.toMatchObject({
      businessCode: 'QUOTA_SPACE_LIMIT_EXCEEDED',
    });
    await expect(service.assertCanCreateAgent('owner-1', undefined, tx)).rejects.toMatchObject({
      businessCode: 'QUOTA_AGENT_LIMIT_EXCEEDED',
    });
    expect(tx.spaceMember.count).toHaveBeenCalledTimes(1);
    expect(tx.agent.count).toHaveBeenCalledTimes(1);
  });

  it('never overwrites persisted Plus quota with Free if upstream store response carries a foreign appId', async () => {
    const store = new Map<string, string>();
    const redis: any = {
      get: jest.fn(async (k: string) => store.get(k) ?? null),
      set: jest.fn(async (k: string, v: string) => { store.set(k, v); }),
      del: jest.fn(async (k: string) => { store.delete(k); }),
      incrementByWithWindow: jest.fn(async () => 0),
    };
    const { prisma, client, sessions } = makeMocks({
      enabled: true,
      spacesCount: 5,
      storeResponse: {
        ok: true,
        status: 200,
        data: {
          appId: '909e1319-20f9-492c-a659-5d3d24bdcf9a', // foreign SuperWagie appId
          memberships: [{ tierId: 'max_monthly', name: 'Max 月付', current: true }],
        },
      },
    });
    const svc = new UniHubQuotaService(prisma, client, sessions, redis);

    // Seed valid Plus entitlement in Redis
    svc.primeFromActiveSubscriptions('owner-1', [
      {
        tierId: 'plus_monthly',
        tierRank: 10,
        current: true,
        periodEnd: new Date(Date.now() + 10 * 86_400_000).toISOString(),
        entitlementKeys: ['tier=plus', 'quota:max_spaces=8'],
      },
    ]);
    await new Promise((r) => setImmediate(r));
    svc.invalidateUser('owner-1');

    // Foreign-app response is ignored; persisted Plus quota (8 spaces) remains intact
    await expect(svc.assertCanCreateSpace('owner-1', 'seamless.sid')).resolves.toBeUndefined();
    expect(store.has('unihub:quota:owner:owner-1')).toBe(true);
  });
});
