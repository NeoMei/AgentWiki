import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { hash } from 'bcryptjs';
import { AuthService } from '../auth.service';
import { CombinedAuthGuard } from '../combined-auth.guard';
import { SeamlessUniHubAuthService } from './seamless-unihub-auth.service';
import { SeamlessUniHubClient } from './seamless-unihub-client';
import { UniHubClient } from './unihub-client';
import { UniHubSessionService } from './unihub-session.service';

const APP_ID = '6c4b7f5a-3e8d-4c19-9a42-7f2e8b1d5c30';
const PUBLIC_ORIGIN = 'https://unihub.quukk.com';

function createInMemoryHarness() {
  const redisMap = new Map<string, string>();
  const users = new Map<string, any>();
  const bindings = new Map<string, { namespace: string; localId: string; centralId: string }>();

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

  const prisma: any = {
    user: {
      findFirst: async ({ where }: any) => {
        for (const u of users.values()) {
          if (where.type && u.type !== where.type) continue;
          if (where.deletedAt === null && u.deletedAt !== null) continue;
          if (where.lockedAt === null && u.lockedAt !== null) continue;
          if (where.email?.equals && u.email.toLowerCase() !== where.email.equals.toLowerCase()) continue;
          return u;
        }
        return null;
      },
      findUnique: async ({ where }: any) => {
        const u = users.get(where.id);
        if (!u) return null;
        if (where.type && u.type !== where.type) return null;
        if (where.deletedAt === null && u.deletedAt !== null) return null;
        if (where.lockedAt === null && u.lockedAt !== null) return null;
        return u;
      },
      create: async ({ data }: any) => {
        const id = 'usr_' + (users.size + 1);
        const created = {
          id,
          email: data.email,
          name: data.name,
          type: data.type || 'human',
          platformRole: 'user',
          password: null,
          authVersion: 0,
          mustChangePassword: false,
          deletedAt: null,
          lockedAt: null,
        };
        users.set(id, created);
        if (data.uniHubAppBindings?.create) {
          const b = data.uniHubAppBindings.create;
          bindings.set(`${b.namespace}:${id}`, { namespace: b.namespace, localId: id, centralId: b.centralId });
        }
        return created;
      },
    },
    uniHubAppBinding: {
      findFirst: async ({ where, include }: any) => {
        const namespaces: string[] = Array.isArray(where?.namespace?.in)
          ? where.namespace.in
          : where?.namespace
            ? [where.namespace]
            : [];
        for (const b of bindings.values()) {
          if (namespaces.length > 0 && !namespaces.includes(b.namespace)) continue;
          if (where.localId && b.localId !== where.localId) continue;
          if (where.centralId && b.centralId !== where.centralId) continue;
          if (include?.user) {
            return { ...b, user: users.get(b.localId) };
          }
          return b;
        }
        return null;
      },
      findUnique: async ({ where, include }: any) => {
        let found: { namespace: string; localId: string; centralId: string } | null = null;
        if (where.namespace_localId) {
          found = bindings.get(`${where.namespace_localId.namespace}:${where.namespace_localId.localId}`) ?? null;
        } else if (where.namespace_centralId) {
          for (const b of bindings.values()) {
            if (b.namespace === where.namespace_centralId.namespace && b.centralId === where.namespace_centralId.centralId) {
              found = b;
              break;
            }
          }
        }
        if (!found) return null;
        if (include?.user) {
          return { ...found, user: users.get(found.localId) };
        }
        return found;
      },
      create: async ({ data }: any) => {
        const row = { namespace: data.namespace, localId: data.localId, centralId: data.centralId };
        bindings.set(`${data.namespace}:${data.localId}`, row);
        return row;
      },
    },
    $transaction: async (fn: any) => fn(prisma),
  };

  const config = new ConfigService({
    UNIHUB_SEAMLESS_ENABLED: 'true',
    UNIHUB_INTERNAL_URL: 'http://127.0.0.1:14000',
    UNIHUB_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    UNIHUB_APP_ID: APP_ID,
    JWT_SECRET: 'unit-test-jwt-secret-key',
    UNIHUB_MANAGED_KEY_SECRET: 'unit-test-managed-key-secret-32-bytes',
  });

  const client = new SeamlessUniHubClient(config);
  const legacyIdentityClient = new UniHubClient(new ConfigService({}));
  const sessions = new UniHubSessionService(prisma, legacyIdentityClient, undefined, redis, client);
  const jwt = new JwtService({ secret: 'unit-test-jwt-secret-key', signOptions: { expiresIn: '7d' } });
  const auth = new AuthService(jwt, prisma, sessions, legacyIdentityClient);
  const service = new SeamlessUniHubAuthService(client, prisma, redis, auth, sessions);

  return { client, sessions, jwt, auth, service, users, bindings, redisMap };
}

describe('SeamlessUniHubAuthService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('matches AppLoginClient namespace so existing UniHubAppBinding rows work without migration', () => {
    const { client } = createInMemoryHarness();
    const expected = require('node:crypto')
      .createHash('sha256')
      .update(JSON.stringify([PUBLIC_ORIGIN, APP_ID]))
      .digest('hex');
    expect(client.namespace).toBe(expected);
  });

  it('auto-creates a phone-only new user, seals Device Bearer in Redis, and verifies/revokes session', async () => {
    const { client, sessions, jwt, auth, service, users } = createInMemoryHarness();
    const requestSpy = jest.spyOn(client, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/api/device/native/code/verify') {
        return { ok: true, status: 200, data: { status: 'issued', accessToken: 'device-bearer-token-1' } };
      }
      if (endpoint === '/api/device/session') {
        return {
          ok: true,
          status: 200,
          data: {
            user: { id: '11111111-2222-4333-8444-555555555555', name: '', email: '', phone: '8613812345678' },
            accountId: 'acc-personal-1',
            accessTier: 'paid',
          },
        };
      }
      if (endpoint === '/api/device/logout') {
        return { ok: true, status: 204, data: null };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    const outcome = await service.verifyVerificationCode({
      verificationId: 'ver_123456789012345',
      code: '888666',
    });

    expect(outcome.status).toBe('issued');
    expect((outcome as any).user.phone).toBe('138****5678');
    expect((outcome as any).user.name).toBe('138****5678');
    expect(users.size).toBe(1);

    // Browser receives only AgentWiki JWT, never raw Device Bearer
    expect(JSON.stringify(outcome)).not.toContain('device-bearer-token-1');
    const decoded = jwt.verify((outcome as any).access_token);
    expect(decoded.unihubSid).toMatch(/^seamless\./);

    // AuthService.validateJwtUser verifies the sealed seamless session
    const validated = await auth.validateJwtUser(decoded.sub, decoded.unihubSid);
    expect(validated?.userId).toBe((outcome as any).user.id);

    // Server can read active seamless session for background billing / key provisioning
    const active = await sessions.readActiveSeamlessSessionForUser(decoded.sub);
    expect(active?.session.accessToken).toBe('device-bearer-token-1');

    // Revoke clears Redis session and calls upstream logout
    await sessions.revoke(decoded.unihubSid, decoded.sub);
    expect(await auth.validateJwtUser(decoded.sub, decoded.unihubSid)).toBeNull();
    expect(requestSpy).toHaveBeenCalledWith('/api/device/logout', expect.objectContaining({
      method: 'POST',
      bearer: 'device-bearer-token-1',
    }));
  });

  it('auto-binds an unbound legacy AgentWiki user on first password login when central password matches', async () => {
    const { client, service, users, bindings } = createInMemoryHarness();
    const legacyPasswordHash = await hash('LegacyPass123', 10);
    users.set('legacy_u1', {
      id: 'legacy_u1',
      email: 'veteran@agentwiki.org',
      name: 'Veteran Author',
      type: 'human',
      platformRole: 'user',
      password: legacyPasswordHash,
      authVersion: 2,
      mustChangePassword: false,
      deletedAt: null,
      lockedAt: null,
    });

    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/api/device/native/login') {
        return { ok: true, status: 200, data: { status: 'issued', accessToken: 'bearer-vet' } };
      }
      if (endpoint === '/api/device/session') {
        return {
          ok: true,
          status: 200,
          data: {
            user: { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', name: 'Veteran', email: 'veteran@agentwiki.org', phone: '' },
            accountId: 'acc-1',
            accessTier: 'paid',
          },
        };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    const res = await service.loginWithPassword({
      identifierType: 'email',
      identifier: 'Veteran@AgentWiki.org',
      password: 'LegacyPass123',
    });

    expect(res.status).toBe('issued');
    expect((res as any).user.id).toBe('legacy_u1');
    expect(bindings.get(`${client.namespace}:legacy_u1`)?.centralId).toBe('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  });

  it('onboards a legacy AgentWiki user without a UniHub account via inline email verification and preserves their original local ID', async () => {
    const { client, service, users, bindings } = createInMemoryHarness();
    const legacyPasswordHash = await hash('OldSecret123', 10);
    users.set('legacy_u2', {
      id: 'legacy_u2',
      email: 'founder@agentwiki.org',
      name: 'Founder',
      type: 'human',
      platformRole: 'super_admin',
      password: legacyPasswordHash,
      authVersion: 0,
      mustChangePassword: false,
      deletedAt: null,
      lockedAt: null,
    });

    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/api/device/native/login') {
        return { ok: false, status: 401, data: { error: 'invalid_credentials' } };
      }
      if (endpoint === '/api/device/native/code/send') {
        return {
          ok: true,
          status: 200,
          data: {
            status: 'verification_required',
            verificationId: 'ver_legacy_onboard_123456',
            intent: 'register',
            identifierType: 'email',
            requirePassword: true,
            resendAfter: 60,
          },
        };
      }
      if (endpoint === '/api/device/native/code/verify') {
        return { ok: true, status: 200, data: { status: 'issued', accessToken: 'bearer-onboarded' } };
      }
      if (endpoint === '/api/device/session') {
        return {
          ok: true,
          status: 200,
          data: {
            user: { id: '99999999-8888-4777-8666-555555555555', name: '', email: 'founder@agentwiki.org', phone: '' },
            accountId: 'acc-founder',
            accessTier: 'paid',
          },
        };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    const step1 = await service.loginWithPassword({
      identifierType: 'email',
      identifier: 'founder@agentwiki.org',
      password: 'OldSecret123',
    });

    expect(step1).toMatchObject({
      status: 'legacy_migration_verification_required',
      verificationId: 'ver_legacy_onboard_123456',
      requirePassword: true,
    });

    const step2 = await service.verifyVerificationCode({
      verificationId: 'ver_legacy_onboard_123456',
      code: '123456',
      password: 'OldSecret123',
    });

    expect(step2.status).toBe('issued');
    expect((step2 as any).user.id).toBe('legacy_u2');
    expect((step2 as any).user.platformRole).toBe('super_admin');
    expect(bindings.get(`${client.namespace}:legacy_u2`)?.centralId).toBe('99999999-8888-4777-8666-555555555555');
  });

  it('requires original AgentWiki password proof when logging into an unlinked legacy email via verification code', async () => {
    const { client, service, users, bindings } = createInMemoryHarness();
    users.set('legacy_u3', {
      id: 'legacy_u3',
      email: 'alice@agentwiki.org',
      name: 'Alice Original',
      type: 'human',
      platformRole: 'user',
      password: await hash('AliceLocalPwd9', 10),
      authVersion: 1,
      mustChangePassword: false,
      deletedAt: null,
      lockedAt: null,
    });

    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/api/device/native/code/verify') {
        return { ok: true, status: 200, data: { status: 'issued', accessToken: 'bearer-alice-code' } };
      }
      if (endpoint === '/api/device/session') {
        return {
          ok: true,
          status: 200,
          data: {
            user: { id: '22222222-3333-4444-8555-666666666666', name: 'Alice Central', email: 'alice@agentwiki.org', phone: '' },
            accountId: 'acc-alice',
            accessTier: 'paid',
          },
        };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    const challenge = await service.verifyVerificationCode({
      verificationId: 'ver_code_login_12345',
      code: '112233',
    });

    expect(challenge.status).toBe('legacy_password_required');
    const linkToken = (challenge as any).linkToken;
    expect(linkToken).toHaveLength(43);

    // Wrong password rejected
    await expect(
      service.bindLegacyAccountWithPassword({ linkToken, password: 'WrongPassword' }),
    ).rejects.toThrow();

    // Correct original AgentWiki password completes binding and issues session
    const finished = await service.bindLegacyAccountWithPassword({
      linkToken,
      password: 'AliceLocalPwd9',
    });
    expect(finished.status).toBe('issued');
    expect(finished.user.id).toBe('legacy_u3');
    expect(bindings.get(`${client.namespace}:legacy_u3`)?.centralId).toBe('22222222-3333-4444-8555-666666666666');
  });

  it('recognizes legacy AppLoginClient bindings hashed with trailing slash origin or uppercase appId, and preserves unihubSid in CombinedAuthGuard', async () => {
    const { client, jwt, auth, service, users, bindings } = createInMemoryHarness();
    users.set('legacy_bound_1', {
      id: 'legacy_bound_1',
      email: 'bound@agentwiki.org',
      name: 'Already Bound User',
      type: 'human',
      platformRole: 'user',
      password: null,
      authVersion: 0,
      mustChangePassword: false,
      deletedAt: null,
      lockedAt: null,
    });

    const legacyNamespace = require('node:crypto')
      .createHash('sha256')
      .update(JSON.stringify([`${PUBLIC_ORIGIN}/`, APP_ID.toUpperCase()]))
      .digest('hex');
    bindings.set(`${legacyNamespace}:legacy_bound_1`, {
      namespace: legacyNamespace,
      localId: 'legacy_bound_1',
      centralId: '77777777-6666-4555-8444-333333333333',
    });

    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/api/device/native/login') {
        return { ok: true, status: 200, data: { status: 'issued', accessToken: 'bearer-bound-user' } };
      }
      if (endpoint === '/api/device/session') {
        return {
          ok: true,
          status: 200,
          data: {
            user: { id: '77777777-6666-4555-8444-333333333333', name: 'Bound', email: 'bound@agentwiki.org', phone: '' },
            accountId: 'acc-ent-9',
            accessTier: 'paid',
          },
        };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    const res = await service.loginWithPassword({
      identifierType: 'email',
      identifier: 'bound@agentwiki.org',
      password: 'CentralPassword99',
    });
    expect(res.status).toBe('issued');
    expect((res as any).user.id).toBe('legacy_bound_1');
    expect(users.size).toBe(1);

    // CombinedAuthGuard attaches unihubSid to request.user
    const guard = new CombinedAuthGuard(jwt, auth, { record: jest.fn() } as any);
    const req: any = {
      headers: { authorization: `Bearer ${(res as any).access_token}` },
      url: '/api/billing/store',
    };
    const canActivate = await guard.canActivate({
      switchToHttp: () => ({ getRequest: () => req }),
    } as any);
    expect(canActivate).toBe(true);
    expect(req.user.userId).toBe('legacy_bound_1');
    expect(req.user.unihubSid).toMatch(/^seamless\./);
  });

  it('does not resurrect a concurrently revoked seamless session when delayed upstream verify resolves', async () => {
    const { client, sessions, redisMap } = createInMemoryHarness();
    const opened = await sessions.openSeamlessSession({
      localUserId: 'u_race',
      centralUserId: 'c_race',
      accountId: 'acc_race',
      accessTier: 'paid',
      accessToken: 'bearer-race',
      expiresAtMs: Date.now() + 3600_000,
    });

    // Force session past the 5-minute verify interval
    const sessionKey = `auth:unihub:seamless-session:${client.namespace}:${opened.sid}`;
    const current = client.unsealJson<any>(redisMap.get(sessionKey))!;
    redisMap.set(sessionKey, client.sealJson({ ...current, lastVerifiedAtMs: Date.now() - 10 * 60 * 1000 }));

    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/api/device/session') {
        // Simulate concurrent logout finishing while /api/device/session is in flight
        await sessions.revoke(opened.sid, 'u_race');
        return {
          ok: true,
          status: 200,
          data: { user: { id: 'c_race' }, accountId: 'acc_race', accessTier: 'paid' },
        };
      }
      if (endpoint === '/api/device/logout') {
        return { ok: true, status: 204, data: null };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    const verified = await sessions.verify(opened.sid, 'u_race');
    expect(verified).toBe(false);
    expect(await sessions.readSeamlessSession(opened.sid, 'u_race')).toBeNull();
    expect(await sessions.readActiveSeamlessSessionForUser('u_race')).toBeNull();
  });

  it('exchanges host device bearer into an AgentWiki-scoped token during handoff and isolates logout from the host device token', async () => {
    const { client, sessions, jwt, service } = createInMemoryHarness();
    const expiresAt = new Date(Date.now() + 3600_000).toISOString();
    const requestSpy = jest.spyOn(client, 'request').mockImplementation(async (endpoint: string, options?: any) => {
      if (
        endpoint === '/api/device/exchange'
        && options?.bearer === 'shared-superwagie-device-token'
        && options?.body?.appId === client.appId
      ) {
        return {
          ok: true,
          status: 200,
          data: {
            status: 'issued',
            appId: client.appId,
            accessToken: 'agentwiki-scoped-device-token',
            expiresAt,
            exchanged: true,
          },
        };
      }
      if (endpoint === '/api/device/session' && options?.bearer === 'agentwiki-scoped-device-token') {
        return {
          ok: true,
          status: 200,
          data: {
            user: { id: 'central_sw_1', name: 'SuperWagie User', email: 'sw@example.com', phone: '+8613800138000' },
            accountId: 'acc_sw_1',
            accessTier: 'paid',
            expiresAt,
          },
        };
      }
      if (endpoint === '/api/device/logout') {
        return { ok: true, status: 204, data: null };
      }
      throw new Error('Unexpected endpoint: ' + endpoint + ' bearer=' + options?.bearer);
    });

    const started = await service.startDeviceHandoff({ accessToken: 'shared-superwagie-device-token' });
    expect(started.status).toBe('ready');
    if (started.status !== 'ready') throw new Error('expected ready handoff');
    expect(started.handoffCode).toMatch(/^[A-Za-z0-9_-]{32,128}$/);

    const exchanged = await service.exchangeDeviceHandoff({ handoffCode: started.handoffCode });
    expect(exchanged.status).toBe('issued');
    expect(exchanged.user.email).toBe('sw@example.com');

    // Second exchange of the same single-use code must fail
    await expect(service.exchangeDeviceHandoff({ handoffCode: started.handoffCode })).rejects.toThrow();

    const decoded = jwt.decode(exchanged.access_token) as { sub: string; unihubSid: string };
    const stored = await sessions.readSeamlessSession(decoded.unihubSid, decoded.sub);
    expect(stored?.accessToken).toBe('agentwiki-scoped-device-token');
    expect(stored?.appId).toBe(client.appId);
    expect(stored?.sharedDeviceGrant).toBeFalsy();

    // Revoking the AgentWiki seamless session revokes ONLY the AgentWiki-scoped token, NEVER the host's SuperWagie token
    await sessions.revoke(decoded.unihubSid, decoded.sub);
    expect(requestSpy).toHaveBeenCalledWith(
      '/api/device/logout',
      expect.objectContaining({ bearer: 'agentwiki-scoped-device-token' }),
    );
    expect(requestSpy).not.toHaveBeenCalledWith(
      '/api/device/logout',
      expect.objectContaining({ bearer: 'shared-superwagie-device-token' }),
    );
    expect(await sessions.readSeamlessSession(decoded.unihubSid, decoded.sub)).toBeNull();
  });

  it('preserves sharedDeviceGrant logout protection when the handed-off token is already AgentWiki-scoped (exchanged=false)', async () => {
    const { client, sessions, jwt, service } = createInMemoryHarness();
    const expiresAt = new Date(Date.now() + 3600_000).toISOString();
    const requestSpy = jest.spyOn(client, 'request').mockImplementation(async (endpoint: string, options?: any) => {
      if (endpoint === '/api/device/exchange' && options?.bearer === 'already-agentwiki-token') {
        return {
          ok: true,
          status: 200,
          data: {
            status: 'issued',
            appId: client.appId,
            accessToken: 'already-agentwiki-token',
            expiresAt,
            exchanged: false,
          },
        };
      }
      if (endpoint === '/api/device/session' && options?.bearer === 'already-agentwiki-token') {
        return {
          ok: true,
          status: 200,
          data: {
            user: { id: 'central_aw_1', name: 'AW User', email: 'aw@example.com', phone: '' },
            accountId: 'acc_aw_1',
            accessTier: 'paid',
            expiresAt,
          },
        };
      }
      if (endpoint === '/api/device/logout') {
        return { ok: true, status: 204, data: null };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    const started = await service.startDeviceHandoff({ accessToken: 'already-agentwiki-token' });
    if (started.status !== 'ready') throw new Error('expected ready handoff');
    const exchanged = await service.exchangeDeviceHandoff({ handoffCode: started.handoffCode });
    const decoded = jwt.decode(exchanged.access_token) as { sub: string; unihubSid: string };

    await sessions.revoke(decoded.unihubSid, decoded.sub);
    expect(requestSpy).not.toHaveBeenCalledWith('/api/device/logout', expect.anything());
  });

  it('forwards optional referralCode during register verification flow and translates invalid_referral_code', async () => {
    const { client, service } = createInMemoryHarness();
    const sentBodies: any[] = [];
    const verifyBodies: any[] = [];

    jest.spyOn(client, 'request').mockImplementation(async (endpoint: string, init?: any) => {
      if (endpoint === '/api/device/native/code/send') {
        sentBodies.push(init?.body);
        if (init?.body?.referralCode === 'INVALID99') {
          return { ok: false, status: 422, data: { error: 'invalid_referral_code' } };
        }
        return {
          ok: true,
          status: 200,
          data: {
            status: 'verification_required',
            verificationId: 'vid-ref-01',
            intent: init?.body?.intent,
            identifierType: init?.body?.identifierType,
            requirePassword: true,
            resendAfter: 60,
          },
        };
      }
      if (endpoint === '/api/device/native/code/verify') {
        verifyBodies.push(init?.body);
        return {
          ok: true,
          status: 200,
          data: {
            status: 'issued',
            accessToken: 'bearer-ref-01',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          },
        };
      }
      if (endpoint === '/api/device/session') {
        return {
          ok: true,
          status: 200,
          data: {
            user: { id: 'central_ref_1', name: '新用户', email: 'newref@example.com', phone: '' },
            accountId: 'acc_ref_1',
            accessTier: 'paid',
          },
        };
      }
      throw new Error('Unexpected endpoint: ' + endpoint);
    });

    await expect(
      service.sendVerificationCode({
        intent: 'register',
        identifierType: 'email',
        identifier: 'newref@example.com',
        referralCode: 'INVALID99',
      }),
    ).rejects.toThrow('邀请码无效或已停用');

    await service.sendVerificationCode({
      intent: 'login',
      identifierType: 'email',
      identifier: 'newref@example.com',
      referralCode: 'UH7K9M2P',
    });
    expect(sentBodies[1].referralCode).toBeUndefined();

    await service.sendVerificationCode({
      intent: 'register',
      identifierType: 'email',
      identifier: 'newref@example.com',
      referralCode: 'UH7K9M2P',
    });
    expect(sentBodies[2].referralCode).toBe('UH7K9M2P');

    const verified = await service.verifyVerificationCode({
      verificationId: 'vid-ref-01',
      code: '123456',
      password: 'Password123!',
      referralCode: 'UH7K9M2P',
    });
    expect((verified as any).status).toBe('issued');
    expect(verifyBodies[0].referralCode).toBe('UH7K9M2P');
  });
});
