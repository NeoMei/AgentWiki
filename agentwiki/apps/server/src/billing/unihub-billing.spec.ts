import { ConfigService } from '@nestjs/config';
import { OpencodeCliRunner } from '../assist/opencode.runner';
import { OpencodeModelRouter } from '../assist/opencode.router';
import { readRoutingConfig } from '../assist/opencode.config';
import { EMPTY_USAGE, OpencodeExecutionError } from '../assist/opencode.types';
import { SeamlessUniHubAuthService } from '../core/auth/unihub/seamless-unihub-auth.service';
import { SeamlessUniHubClient } from '../core/auth/unihub/seamless-unihub-client';
import { UniHubClient } from '../core/auth/unihub/unihub-client';
import { UniHubSessionService } from '../core/auth/unihub/unihub-session.service';
import { formatUnitsToCredits, UniHubBillingService } from './unihub-billing.service';
import { UniHubManagedKeyService } from './unihub-managed-key.service';

const APP_ID = '6c4b7f5a-3e8d-4c19-9a42-7f2e8b1d5c30';

function createBillingHarness() {
  const redisMap = new Map<string, string>();
  const redis = {
    async getStrict(key: string) {
      return redisMap.get(key) ?? null;
    },
    async setStrict(key: string, value: string) {
      redisMap.set(key, value);
    },
    async deleteStrict(key: string) {
      return redisMap.delete(key) ? 1 : 0;
    },
    async deleteIfValueMatches(key: string, expected: string) {
      if (redisMap.get(key) === expected) {
        redisMap.delete(key);
        return true;
      }
      return false;
    },
    async setIfValueMatches(key: string, expected: string, nextValue: string) {
      if (redisMap.get(key) === expected) {
        redisMap.set(key, nextValue);
        return true;
      }
      return false;
    },
  } as any;

  const config = new ConfigService({
    UNIHUB_SEAMLESS_ENABLED: 'true',
    UNIHUB_INTERNAL_URL: 'http://127.0.0.1:14000',
    UNIHUB_PUBLIC_ORIGIN: 'https://unihub.quukk.com',
    UNIHUB_APP_ID: APP_ID,
    UNIHUB_GATEWAY_URL: 'https://llmrouter.quukk.com',
    UNIHUB_MANAGED_KEY_SECRET: 'test-managed-secret-key-32-bytes-long',
    JWT_SECRET: 'test-jwt-secret',
  });

  const client = new SeamlessUniHubClient(config);
  const sessions = new UniHubSessionService({} as any, new UniHubClient(new ConfigService({})), undefined, redis, client);
  const managedKeys = new UniHubManagedKeyService(client, redis, sessions, config);
  const seamlessAuth = { registerOnSessionIssued: jest.fn() } as unknown as SeamlessUniHubAuthService;
  const billing = new UniHubBillingService(client, sessions, managedKeys, seamlessAuth);

  return { client, redisMap, sessions, managedKeys, billing };
}

describe('UniHubManagedKeyService & UniHubBillingService & OpencodeModelRouter integration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('provisions, encrypts at rest, deduplicates, and rotates server-managed uh_live_... keys', async () => {
    const { client, redisMap, sessions, managedKeys } = createBillingHarness();
    const { sid } = await sessions.openSeamlessSession({
      localUserId: 'user_1',
      centralUserId: 'central_1',
      accountId: 'acc_1',
      accessTier: 'paid',
      accessToken: 'device-bearer-1',
      expiresAtMs: Date.now() + 3600_000,
    });

    let issuedCount = 0;
    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/api/device/keys') {
        issuedCount += 1;
        return {
          ok: true,
          status: 201,
          data: {
            plaintextKey: `uh_live_secret_key_${issuedCount}`,
            key: { id: `k_${issuedCount}`, keyPrefix: 'uh_live_secret_k', accountId: 'acc_1' },
          },
        };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    // Concurrent calls share one single upstream POST /api/device/keys request
    const [k1, k2] = await Promise.all([
      managedKeys.ensureManagedApiKeyForUser('user_1', { unihubSid: sid }),
      managedKeys.ensureManagedApiKeyForUser('user_1', { unihubSid: sid }),
    ]);
    expect(k1).toBe('uh_live_secret_key_1');
    expect(k2).toBe('uh_live_secret_key_1');
    expect(issuedCount).toBe(1);

    // Encrypted at rest: raw plaintext key never appears anywhere in Redis values
    for (const val of redisMap.values()) {
      expect(val).not.toContain('uh_live_secret_key_1');
      expect(val).not.toContain('device-bearer-1');
    }

    // Invalidation forces fresh key rotation on next ensure
    await managedKeys.invalidateKeyForUser('user_1');
    const rotated = await managedKeys.ensureManagedApiKeyForUser('user_1');
    expect(rotated).toBe('uh_live_secret_key_2');
    expect(issuedCount).toBe(2);
  });

  it('formats store summary, topups, checkout WALLET_INSUFFICIENT_FUNDS, and activity usage', async () => {
    const { client, sessions, billing } = createBillingHarness();
    const { sid } = await sessions.openSeamlessSession({
      localUserId: 'user_2',
      centralUserId: 'central_2',
      accountId: 'acc_2',
      accessTier: 'paid',
      accessToken: 'device-bearer-2',
      expiresAtMs: Date.now() + 3600_000,
    });

    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/api/device/store') {
        return {
          ok: true,
          status: 200,
          data: {
            account: { id: 'acc_2', name: '个人账户', kind: 'personal' },
            currency: 'CNY',
            catalog: {
              versionId: 'ver_1',
              cards: [
                { tierId: 'pack_1000', productType: 'credit_pack', rule: { priceMinor: 990, packCredits: 1000 }, display: { name: '轻量体验包' } },
                { tierId: 'pro_monthly', productType: 'membership', rule: { priceMinor: 4900, baseCredits: 8000 }, display: { name: '天枢 Pro 月卡' } },
              ],
            },
            credits: { availableUnits: '1500500000', heldUnits: '2000000' },
            wallet: { availableMinor: 1250 },
            memberships: [{ id: 'sub_1', tierId: 'pro_monthly', current: true }],
            providers: ['wechat', 'alipay'],
            orders: [{ id: 'ord_1', name: '轻量体验包', paidMinor: 990, status: 'fulfilled' }],
          },
        };
      }
      if (endpoint === '/api/device/keys') {
        return { ok: true, status: 201, data: { plaintextKey: 'uh_live_warm_key' } };
      }
      if (endpoint === '/api/device/checkout') {
        return { ok: false, status: 402, data: { error: 'insufficient_funds' } };
      }
      if (endpoint === '/api/device/activity') {
        return {
          ok: true,
          status: 200,
          data: {
            summary: { calls: 1, settled: 1 },
            entries: [
              { id: 'h1', requestId: 'req_1', status: 'settled', authorizedUnits: '5000000', settledUnits: '3250000', usage: { model: 'deepseek-flash', operation: 'chat' } },
            ],
          },
        };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    expect(formatUnitsToCredits('1500500000')).toBe(1500.5);
    const summary = await billing.getStoreSummary('user_2', sid);
    expect(summary.availableCredits).toBe(1500.5);
    expect(summary.walletYuan).toBe('12.50');
    expect(summary.creditPacks).toHaveLength(1);
    expect(summary.memberships).toHaveLength(1);
    expect(summary.activeSubscriptions).toHaveLength(1);

    await expect(
      billing.checkoutProduct('user_2', sid, { versionId: 'ver_1', tierId: 'pro_monthly' }),
    ).rejects.toMatchObject({ errorCode: 'WALLET_INSUFFICIENT_FUNDS' });

    const activity = await billing.getActivity('user_2', sid);
    expect(activity.entries[0]).toMatchObject({ model: 'deepseek-flash', settledCredits: 3.25 });

    // Pre-upgrade native JWT user without seamless session receives 200 { authRequired: true } on store summary (never 401 logout) and 409 UNIHUB_AUTH_REQUIRED on mutations
    const unactivated = await billing.getStoreSummary('legacy_native_user', undefined);
    expect(unactivated.authRequired).toBe(true);
    await expect(
      billing.createTopup('legacy_native_user', undefined, { provider: 'wechat', amountYuan: 10 }),
    ).rejects.toMatchObject({ status: 409, errorCode: 'UNIHUB_AUTH_REQUIRED' });
  });

  it('injects unihub openai-compatible provider into OpenCode v1/v2 config and classifies 402 insufficient_credits without poisoning model health', async () => {
    const config = new ConfigService({});
    const runner = new OpencodeCliRunner(config);
    const unihubProvider = {
      baseURL: 'https://llmrouter.quukk.com/v1',
      apiKey: 'uh_live_user_specific_key',
      models: ['deepseek-flash', 'deepseek-v4-pro'],
    };

    const v1 = (runner as any).isolatedConfig(undefined, 1, unihubProvider);
    expect(v1.provider.unihub).toMatchObject({
      npm: '@ai-sdk/openai-compatible',
      options: { baseURL: 'https://llmrouter.quukk.com/v1', apiKey: 'uh_live_user_specific_key' },
    });
    expect(Object.keys(v1.provider.unihub.models)).toEqual(['deepseek-flash', 'deepseek-v4-pro']);

    const v2 = (runner as any).isolatedConfig(undefined, 2, unihubProvider);
    expect(v2.providers.unihub).toMatchObject({
      package: 'aisdk:@ai-sdk/openai-compatible',
      settings: { baseURL: 'https://llmrouter.quukk.com/v1', apiKey: 'uh_live_user_specific_key' },
    });
    expect(v2.providers.unihub.models['deepseek-flash'].capabilities.tools).toBe(true);

    // Classify 402 / insufficient_credits
    expect(
      (runner as any).classifyOutputFailure(JSON.stringify({ type: 'error', error: { status: 402, message: 'insufficient_credits' } }), ''),
    ).toBe('insufficient_credits');

    // Router routes user turn through UniHub provider and stops immediately on insufficient_credits without tripping global circuit breaker
    const health = {
      get: jest.fn(async () => ({ openUntil: null, failures: 0 })),
      tryAcquireProbe: jest.fn(),
      recordFailure: jest.fn(),
      recordSuccess: jest.fn(),
    };
    const mockRunner: any = {
      buildPrompt: () => 'rewrite page',
      buildDecisionPrompt: () => 'decide',
      runModel: jest.fn()
        .mockRejectedValueOnce(new OpencodeExecutionError('insufficient_credits', 'insufficient_credits', 'global', EMPTY_USAGE)),
    };
    const resolver = {
      enabled: true,
      resolveForUser: jest.fn(async () => unihubProvider),
      invalidateKeyForUser: jest.fn(),
    };
    const router = new OpencodeModelRouter(
      { getModels: jest.fn() } as any,
      mockRunner,
      health as any,
      new ConfigService({}),
      () => 1000,
      resolver,
    );
    router.onModuleInit();

    await expect(
      router.run({ taskId: 'task_99', intent: 'Polish intro', requestedByUserId: 'user_99', pageSnapshot: { title: 'T', content: 'C' }, mode: 'question' }),
    ).rejects.toThrow('OpenCode routing failed: insufficient_credits');

    expect(resolver.resolveForUser).toHaveBeenCalledWith('user_99', 'task_99');
    expect(mockRunner.runModel).toHaveBeenCalledWith(
      'rewrite page',
      'unihub/deepseek-flash',
      expect.any(Number),
      undefined,
      expect.objectContaining({ unihubProvider }),
    );
    expect(health.recordFailure).not.toHaveBeenCalled();
  });

  it('pins concurrent tasks to their submitting billing account and retries the current model once after auth_failed key rotation', async () => {
    const { client, sessions, managedKeys, billing } = createBillingHarness();
    const personalSession = await sessions.openSeamlessSession({
      localUserId: 'user_multi',
      centralUserId: 'central_multi',
      accountId: 'acc_personal',
      accessTier: 'paid',
      accessToken: 'bearer-personal',
      expiresAtMs: Date.now() + 3600_000,
    });
    const enterpriseSession = await sessions.openSeamlessSession({
      localUserId: 'user_multi',
      centralUserId: 'central_multi',
      accountId: 'acc_enterprise',
      accessTier: 'paid',
      accessToken: 'bearer-enterprise',
      expiresAtMs: Date.now() + 3600_000,
    });

    const checkoutIdempotencyKeys: string[] = [];
    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string, opts?: any) => {
      if (endpoint === '/api/device/keys') {
        const acct = opts?.bearer === 'bearer-personal' ? 'acc_personal' : 'acc_enterprise';
        return {
          ok: true,
          status: 201,
          data: {
            plaintextKey: `uh_live_${acct}_key`,
            key: { id: `id_${acct}`, keyPrefix: 'uh_live_acct', accountId: acct },
          },
        };
      }
      if (endpoint === '/api/device/checkout') {
        checkoutIdempotencyKeys.push(opts?.body?.idempotencyKey);
        return { ok: true, status: 200, data: { orderId: 'ord_retry_ok' } };
      }
      if (endpoint === '/api/device/store') {
        return { ok: false, status: 503, data: null };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    // Pin task_personal to personalSession EVEN THOUGH enterpriseSession was opened more recently
    await managedKeys.bindTaskBillingSession('task_personal', 'user_multi', personalSession.sid);
    await managedKeys.bindTaskBillingSession('task_enterprise', 'user_multi', enterpriseSession.sid);

    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ id: 'deepseek-flash', capability_metadata: { operations: ['chat'] } }] }),
    } as any);

    const personalResolved = await managedKeys.resolveForUser('user_multi', 'task_personal');
    const enterpriseResolved = await managedKeys.resolveForUser('user_multi', 'task_enterprise');
    expect(personalResolved?.apiKey).toBe('uh_live_acc_personal_key');
    expect(enterpriseResolved?.apiKey).toBe('uh_live_acc_enterprise_key');

    // Explicit client idempotencyKey is forwarded verbatim to /api/device/checkout
    await billing.checkoutProduct('user_multi', personalSession.sid, {
      versionId: 'ver_1',
      tierId: 'pack_1000',
      idempotencyKey: '11111111-2222-4333-8444-555555555555',
    });
    expect(checkoutIdempotencyKeys).toEqual(['11111111-2222-4333-8444-555555555555']);

    // Single-model deployment retries the SAME candidate after auth_failed key rotation
    let resolveCalls = 0;
    const singleModelResolver = {
      enabled: true,
      resolveForUser: jest.fn(async () => {
        resolveCalls += 1;
        return {
          baseURL: 'https://llmrouter.quukk.com/v1',
          apiKey: resolveCalls === 1 ? 'uh_live_stale_key' : 'uh_live_fresh_key',
          models: ['deepseek-flash'],
        };
      }),
      invalidateKeyForUser: jest.fn(async () => undefined),
    };
    const mockRunner: any = {
      buildPrompt: () => 'summarize',
      buildDecisionPrompt: () => 'decide',
      runModel: jest.fn()
        .mockRejectedValueOnce(new OpencodeExecutionError('auth_failed', 'auth_failed', 'model', EMPTY_USAGE))
        .mockResolvedValueOnce({ summary: 'Rotated and succeeded!', usage: EMPTY_USAGE, cost: 0 }),
    };
    const router = new OpencodeModelRouter(
      { getModels: jest.fn() } as any,
      mockRunner,
      {
        get: jest.fn(async () => ({ openUntil: null, failures: 0 })),
        tryAcquireProbe: jest.fn(),
        recordFailure: jest.fn(),
        recordSuccess: jest.fn(async () => undefined),
      } as any,
      new ConfigService({}),
      () => 1000,
      singleModelResolver,
    );
    router.onModuleInit();

    const out = await router.run({
      taskId: 'task_rot_1',
      intent: 'Summarize',
      requestedByUserId: 'user_multi',
      pageSnapshot: { title: 'T', content: 'C' },
      mode: 'question',
    });
    expect(out.summary).toBe('Rotated and succeeded!');
    expect(singleModelResolver.invalidateKeyForUser).toHaveBeenCalledWith('user_multi', 'task_rot_1');
    expect(mockRunner.runModel).toHaveBeenCalledTimes(2);
    expect(mockRunner.runModel).toHaveBeenNthCalledWith(
      2,
      'summarize',
      'unihub/deepseek-flash',
      expect.any(Number),
      undefined,
      expect.objectContaining({
        unihubProvider: expect.objectContaining({ apiKey: 'uh_live_fresh_key' }),
      }),
    );
  });

  it('self-heals pre-existing foreign-app handoff sessions (SuperWagie -> AgentWiki), purges polluted caches, and restores Plus tier & credits', async () => {
    const { client, sessions, managedKeys, billing } = createBillingHarness();
    billing.onModuleInit();

    const SUPERWAGIE_APP_ID = '909e1319-20f9-492c-a659-5d3d24bdcf9a';
    // Simulate a pre-fix session in Redis holding SuperWagie's bearer (sharedDeviceGrant: true, no appId)
    const { sid } = await sessions.openSeamlessSession({
      localUserId: 'cmsivxymn000012to4eeu7rhd',
      centralUserId: 'central_mei',
      accountId: 'acc_mei',
      accessTier: 'paid',
      accessToken: 'superwagie-max-device-bearer',
      expiresAtMs: Date.now() + 3600_000,
      sharedDeviceGrant: true,
    });

    let exchangeCalls = 0;
    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string, options?: any) => {
      if (endpoint === '/api/device/exchange') {
        exchangeCalls += 1;
        expect(options?.bearer).toBe('superwagie-max-device-bearer');
        expect(options?.body).toEqual({ appId: APP_ID });
        return {
          ok: true,
          status: 200,
          data: {
            status: 'issued',
            appId: APP_ID,
            accessToken: 'agentwiki-plus-device-bearer',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            exchanged: true,
          },
        };
      }
      if (endpoint === '/api/device/store') {
        if (options?.bearer === 'superwagie-max-device-bearer') {
          return {
            ok: true,
            status: 200,
            data: {
              appId: SUPERWAGIE_APP_ID,
              currency: 'CNY',
              credits: { availableUnits: '8250190000', heldUnits: '0' },
              memberships: [{ id: 'sub_sw', tierId: 'max_monthly', name: 'Max 月付', current: true }],
            },
          };
        }
        expect(options?.bearer).toBe('agentwiki-plus-device-bearer');
        return {
          ok: true,
          status: 200,
          data: {
            appId: APP_ID,
            account: { id: 'acc_mei', name: '个人账户', kind: 'personal' },
            currency: 'CNY',
            credits: { availableUnits: '1500000000', heldUnits: '0' },
            wallet: { availableMinor: 0 },
            memberships: [
              {
                id: 'sub_aw_plus',
                tierId: 'plus_monthly',
                name: '天枢 Plus 月卡',
                tierRank: 10,
                current: true,
                periodEnd: '2027-01-11T00:00:00.000Z',
                entitlementKeys: ['tier=plus', 'quota:max_spaces=8', 'quota:max_total_pages=4000'],
              },
            ],
            catalog: { versionId: 'ver_aw', cards: [] },
          },
        };
      }
      if (endpoint === '/api/device/keys') {
        expect(options?.bearer).toBe('agentwiki-plus-device-bearer');
        return {
          ok: true,
          status: 201,
          data: {
            plaintextKey: 'uh_live_agentwiki_scoped_key',
            key: { id: 'k_aw', keyPrefix: 'uh_live_agentwik', accountId: 'acc_mei', appId: APP_ID },
          },
        };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    const summary = await billing.getStoreSummary('cmsivxymn000012to4eeu7rhd', sid);
    expect(exchangeCalls).toBe(1);
    expect(summary.authRequired).toBe(false);
    expect(summary.availableCredits).toBe(1500);
    expect(summary.activeSubscriptions).toHaveLength(1);
    expect(summary.activeSubscriptions[0].name).toBe('天枢 Plus 月卡');

    // Subsequent reads use the healed AgentWiki session without re-exchanging
    const summary2 = await billing.getStoreSummary('cmsivxymn000012to4eeu7rhd', sid);
    expect(exchangeCalls).toBe(1);
    expect(summary2.availableCredits).toBe(1500);

    const key = await managedKeys.ensureManagedApiKeyForUser('cmsivxymn000012to4eeu7rhd', { unihubSid: sid });
    expect(key).toBe('uh_live_agentwiki_scoped_key');
  });
});
