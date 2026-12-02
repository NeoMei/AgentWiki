import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { AppLoginFlow } from './app-login-flow';

function fixture() {
  const user = { id: 'existing', email: 'owner@example.test', name: '原用户', password: 'digest',
    type: 'human', platformRole: 'user', authVersion: 3, lockedAt: null, deletedAt: null, mustChangePassword: false };
  const binding = new Map<string, string>();
  const redis = new Map<string, string>();
  const jwt = new JwtService({ secret: 'isolated-test' });
  const client = { namespace: 'sample', origin: 'https://hub.example.test', callback: 'https://wiki.example.test/api/auth/unihub/callback',
    loginURL: (state: string) => 'https://hub.example.test/login?state=' + state,
    exchange: jest.fn().mockResolvedValue({ userId: 'central', localUserId: user.id }) };
  const db = {
    user: { findUnique: jest.fn(async ({ where }) => !user.mustChangePassword && where.id === user.id ? user : null) },
    uniHubAppBinding: {
      createMany: jest.fn(async ({ data }) => { if (![...binding.values()].includes(data.localId) && !binding.has(data.centralId)) binding.set(data.centralId, data.localId); }),
      findUnique: jest.fn(async ({ where }) => {
        const localId = where.namespace_localId ? [...binding.values()].find(id => id === where.namespace_localId.localId) : binding.get(where.namespace_centralId?.centralId);
        return localId ? { localId } : null;
      }),
    },
  };
  const flow = new AppLoginFlow(client as never, db as never, {
    setStrict: (key: string, value: string) => redis.set(key, value), getStrict: (key: string) => redis.get(key),
    deleteIfValueMatches: (key: string, value: string) => redis.get(key) === value && redis.delete(key),
  } as never, { signToken: () => 'wiki-session', validateJwtUser: () => ({ userId: user.id, authVersion: 3 }) } as never,
  jwt, { openAppSession: () => ({ sid: 'app.session', expiresAt: 100 }) } as never);
  const req = { query: {}, headers: {} } as Request;
  const redirect = jest.fn();
  const response = { set: jest.fn(), redirect, cookie: (k: string, v: string) => { req.headers.cookie = k + '=' + v; } } as unknown as Response;
  async function callback() {
    await flow.start(response, '/space/original?tab=wiki#page');
    const state = new URL(redirect.mock.lastCall[1]).searchParams.get('state')!;
    req.query = { state, code: 'fixture' };
    await flow.callback(req, response);
    return new URL(redirect.mock.lastCall[1], 'https://wiki.example.test');
  }
  return { flow, binding, user, client, req, response, redirect, callback,
    localLogin: () => { req.headers.authorization = 'Bearer ' + jwt.sign({ sub: user.id, authVersion: 3 }); } };
}

test('verified migration and repeat login both issue a session for the original local user', async () => {
  const f = fixture();
  for (let i = 0; i < 2; i++) {
    const url = await f.callback();
    expect(url.pathname + url.search).toBe('/space/original?tab=wiki');
    expect(url.hash).toMatch(/^#aw-sso=[a-f0-9]{64}#page$/);
    const id = url.hash.slice(8, 72);
    f.req.query = { flow: id };
    expect(await f.flow.pending(f.req)).toMatchObject({ mode: 'sso' });
    expect(await f.flow.finish({ mode: 'sso', confirmationId: id }, f.req)).toMatchObject({
      user: { id: f.user.id, platformRole: 'user', authSource: 'unihub' }, returnTo: '/space/original?tab=wiki#page',
    });
    await expect(f.flow.finish({ mode: 'sso', confirmationId: id }, f.req)).rejects.toThrow();
  }
  expect([...f.binding.entries()]).toEqual([['central', f.user.id]]);
});

test('an existing central account needs a native login and explicit confirmation', async () => {
  const f = fixture();
  f.client.exchange.mockResolvedValue({ userId: 'central' });
  const original = await f.callback();
  expect(original.pathname).toBe('/unihub');
  expect(original.searchParams.get('entry')).toBe('hub');
  expect(f.binding.size).toBe(0);
  await expect(f.flow.native({ mode: 'auto' }, f.req, f.response)).rejects.toThrow();
  f.localLogin();
  const { redirectUrl } = await f.flow.native({ mode: 'auto' }, f.req, f.response);
  const id = new URL(redirectUrl, 'https://wiki.example.test').searchParams.get('flow')!;
  f.req.query = { flow: id };
  expect(await f.flow.pending(f.req)).toMatchObject({ mode: 'link', centralUserId: 'central' });
  await expect(f.flow.finish({ mode: 'link', centralUserId: 'other', confirmationId: id }, f.req)).rejects.toThrow();
  expect(f.binding.size).toBe(0);
  expect((await f.flow.finish({ mode: 'link', centralUserId: 'central', confirmationId: id }, f.req)).user.id).toBe(f.user.id);
});

test('a stale callback, binding conflict or account state change cannot start a session', async () => {
  const f = fixture();
  await f.flow.start(f.response, '/');
  f.req.query = { state: 'stale' };
  await expect(f.flow.callback(f.req, f.response)).rejects.toThrow();
  expect(f.client.exchange).not.toHaveBeenCalled();
  f.binding.set('central', 'different');
  await expect(f.callback()).rejects.toThrow();
  f.binding.clear();
  const url = await f.callback();
  f.user.mustChangePassword = true;
  await expect(f.flow.finish({ mode: 'sso', confirmationId: url.hash.slice(8, 72) }, f.req)).rejects.toThrow();
});

test('bound profile entries open the UniHub console', async () => {
  const f = fixture();
  f.localLogin();
  f.binding.set('central', f.user.id);
  expect(await f.flow.status(f.req)).toMatchObject({ bound: true, consoleUrl: 'https://hub.example.test/console' });
  for (const mode of ['open', 'auto']) {
    expect(await f.flow.native({ mode }, f.req, f.response)).toEqual({ redirectUrl: 'https://hub.example.test/console' });
  }
});

test('explicit original login reaches the workspace when the central service is unavailable', async () => {
  const f = fixture();
  f.localLogin();
  const input = { mode: 'auto', workspaceReturnTo: '/spaces/original' };
  expect(await f.flow.native(input, f.req, f.response)).toEqual({ redirectUrl: '/spaces/original' });
});

test('an exchange failure returns to the existing login choices and consumes the original state', async () => {
  const f = fixture();
  f.client.exchange.mockRejectedValueOnce(new Error('expired'));
  const target = await f.callback();
  expect(target.pathname).toBe('/unihub');
  expect(target.searchParams.get('error')).toBe('workspace');
  expect(target.searchParams.get('returnTo')).toBe('/space/original?tab=wiki#page');
  expect(f.binding.size).toBe(0);
  await expect(f.flow.callback(f.req, f.response)).rejects.toThrow();
  expect(f.client.exchange).toHaveBeenCalledTimes(1);
});

test('choosing original login abandons a pending link in another tab', async () => {
  const f = fixture();
  f.client.exchange.mockResolvedValue({ userId: 'central' });
  await f.callback();
  f.localLogin();
  expect(await f.flow.native({ mode: 'auto', workspaceReturnTo: '/profile' }, f.req, f.response))
    .toEqual({ redirectUrl: '/profile' });
  const next = await f.flow.native({ mode: 'auto' }, f.req, f.response);
  expect(next.redirectUrl).toContain('/api/auth/unihub/start?');
  expect(f.binding.size).toBe(0);
});
