import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { PrismaService } from '../../../database/prisma.service';
import { RedisService } from '../../../database/redis.service';
import { AuthService } from '../auth.service';
import { AppLoginClient, type AppLoginIdentity } from './app-login-client';
import { agentWikiReturnTo } from './unihub-client';
import { fingerprintNativeJwt } from './unihub-native-session.service';
import { UniHubSessionService } from './unihub-session.service';

const cookie = 'agentwiki_app_login';
const confirmationTtl = 5 * 60;
const registrationTtl = 30 * 60;
const secret = () => randomBytes(32).toString('base64url');
type Flow = { returnTo: string; state?: string } & (
  | { stage: 'start'; state: string }
  | { stage: 'done' }
  | { stage: 'verify'; centralId: string }
  | { stage: 'link'; centralId: string; localId: string; version: number; fingerprint: string }
  | { stage: 'sso'; centralId: string; localId: string; version: number }
);
type NativeInput = { mode: string; password?: string; workspaceReturnTo?: string; linkReturnTo?: string };
type FinishInput = { mode: string; confirmationId: string; centralUserId?: string; requireSameUser?: boolean; confirmAccountSwitch?: boolean };

@Injectable()
export class AppLoginFlow {
  constructor(readonly client: AppLoginClient, private readonly db: PrismaService, private readonly redis: RedisService,
    private readonly auth: AuthService, private readonly jwt: JwtService, private readonly sessions: UniHubSessionService) {}

  async status(request: Request) {
    const actor = await this.actor(request);
    const namespace = this.client.namespace;
    const bound = actor && Boolean(await this.db.uniHubAppBinding.findUnique({ where: { namespace_localId: { namespace, localId: actor.sub } } }));
    return { enabled: true, defaultLogin: true, ...(actor ? { bound } : {}), ...(bound ? { consoleUrl: this.consoleUrl } : {}) };
  }

  async start(response: Response, returnTo: unknown) {
    const state = secret();
    await this.save(response, { stage: 'start', state, returnTo: agentWikiReturnTo(returnTo) });
    response.redirect(303, this.client.loginURL(state));
  }

  async callback(request: Request, response: Response) {
    response.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    const saved = await this.read(request);
    if (!saved) {
      response.redirect(303, '/unihub?error=workspace&returnTo=%2Fdashboard');
      return;
    }
    if (!saved.flow.state || saved.flow.state !== request.query.state) throw new BadRequestException('Invalid UniHub callback');
    if (saved.flow.stage !== 'start') {
      // A retried browser form can return after the first exchange. Only
      // restore navigation. The original confirmation is still single-use.
      response.redirect(303, this.destination(saved.flow, saved.id));
      return;
    }
    await this.consume(saved);
    const { returnTo, state } = saved.flow;
    let identity: AppLoginIdentity;
    try {
      identity = await this.client.exchange(request.query.code);
    } catch {
      response.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
      response.redirect(303, '/unihub?error=workspace&returnTo=' + encodeURIComponent(returnTo));
      return;
    }
    const binding = await this.binding(identity.userId);
    if (binding && identity.localUserId && binding.localId !== identity.localUserId) throw new ConflictException('UniHub binding conflicts');
    const localId = binding?.localId ?? identity.localUserId ??
      (identity.registrationEmail && await this.registerNewUser(identity.userId, identity.registrationEmail));
    if (!localId) {
      const next = await this.save(response, { stage: 'verify', state, returnTo, centralId: identity.userId });
      response.redirect(303, next);
      return;
    }
    const user = await this.user(localId);
    if (!binding && identity.localUserId) await this.bind(localId, identity.userId);
    const next = await this.save(response, { stage: 'sso', state, localId, version: user.authVersion, centralId: identity.userId, returnTo });
    response.redirect(303, next);
  }

  async native(input: NativeInput, request: Request, response: Response) {
    const saved = await this.read(request);
    if (input.mode === 'auto' && input.workspaceReturnTo !== undefined && await this.actor(request)) {
      if (saved) await this.redis.deleteIfValueMatches(saved.key, saved.raw);
      return { redirectUrl: agentWikiReturnTo(input.workspaceReturnTo) };
    }
    const profileEntry = input.mode === 'auto' && input.linkReturnTo === undefined && input.workspaceReturnTo === undefined;
    if (input.mode === 'open' || (profileEntry && saved?.flow.stage !== 'verify')) {
      const actor = await this.actor(request);
      if (actor && await this.db.uniHubAppBinding.findUnique({
        where: { namespace_localId: { namespace: this.client.namespace, localId: actor.sub } },
      })) return { redirectUrl: this.consoleUrl };
      if (input.mode === 'open') throw new ForbiddenException('AgentWiki account is not linked');
    }
    if (saved?.flow.stage !== 'verify') {
      return { redirectUrl: '/api/auth/unihub/start?returnTo=' + encodeURIComponent(agentWikiReturnTo(input.linkReturnTo ?? input.workspaceReturnTo ?? '/dashboard')) };
    }
    const actor = await this.actor(request);
    if (!actor || actor.sid) throw new UnauthorizedException('AgentWiki password required');
    const user = await this.user(actor.sub);
    if (!user.password || !(input.password ? await this.auth.validatePassword(input.password, user.password)
      : actor.iat && Date.now() / 1000 - actor.iat < 60)) throw new UnauthorizedException('Confirm your AgentWiki password');
    await this.consume(saved);
    const redirectUrl = await this.save(response, { stage: 'link', state: saved.flow.state, localId: user.id, version: user.authVersion,
      fingerprint: actor.fingerprint, centralId: saved.flow.centralId, returnTo: saved.flow.returnTo });
    return { redirectUrl };
  }

  async pending(request: Request) {
    const saved = await this.confirmation(request, request.query.flow);
    const { flow, id } = saved;
    const actor = await this.actor(request);
    const user = await this.user(flow.localId);
    if (user.authVersion !== flow.version) throw new ConflictException('AgentWiki account changed');
    if (flow.stage === 'link') {
      if (actor?.fingerprint !== flow.fingerprint) throw new UnauthorizedException('Original AgentWiki session required');
      return { mode: 'link', confirmationId: id, localEmail: user.email.replace(/^(.).*(@.+)$/u, '$1***$2'),
        centralUserId: flow.centralId, displayName: '', maskedEmail: '…' + flow.centralId.slice(-8) };
    }
    return { mode: 'sso', confirmationId: id, returnTo: flow.returnTo, sameUser: actor?.sub === user.id };
  }

  async finish(input: FinishInput, request: Request) {
    const saved = await this.confirmation(request, input.confirmationId);
    const { flow } = saved;
    if (input.mode !== flow.stage) throw new ConflictException('UniHub login changed');
    const actor = await this.actor(request);
    const user = await this.user(flow.localId);
    if (user.authVersion !== flow.version) throw new ConflictException('AgentWiki account changed');
    if (flow.stage === 'link') {
      if (actor?.fingerprint !== flow.fingerprint || input.centralUserId !== flow.centralId) throw new ForbiddenException('Confirm both accounts');
    } else if (actor?.sub !== user.id && (input.requireSameUser || (actor && !input.confirmAccountSwitch))) {
      throw new ConflictException('Confirm account switch');
    }
    await this.consume(saved);
    if (flow.stage === 'link') await this.bind(user.id, flow.centralId);
    if ((await this.binding(flow.centralId))?.localId !== user.id) throw new ForbiddenException('UniHub binding unavailable');
    const session = await this.sessions.openAppSession(user.id);
    if (flow.state) {
      const done: Flow = { stage: 'done', state: flow.state, returnTo: flow.returnTo };
      await this.redis.setStrict(saved.key, JSON.stringify(done), confirmationTtl);
    }
    return { access_token: this.auth.signToken(user, session), returnTo: flow.returnTo,
      user: { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl ?? null, type: user.type, platformRole: user.platformRole, authSource: 'unihub' } };
  }

  async logout(request: Request, response: Response) {
    const saved = await this.read(request);
    if (saved) await this.redis.deleteIfValueMatches(saved.key, saved.raw);
    response.clearCookie(cookie, this.cookieOptions());
  }

  private get consoleUrl() {
    return new URL('/console', this.client.origin).href;
  }

  private async actor(request: Request) {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    const token = header.slice(7);
    let payload: { sub: string; authVersion?: number; unihubSid?: string; iat?: number };
    try { payload = this.jwt.verify(token); } catch { return null; }
    if (typeof payload.sub !== 'string') return null;
    const fingerprint = fingerprintNativeJwt(token);
    const user = await this.auth.validateJwtUser(payload.sub, payload.unihubSid, fingerprint);
    return user && !user.mustChangePassword && user.authVersion === (payload.authVersion ?? 0)
      ? { sub: payload.sub, iat: payload.iat, sid: payload.unihubSid, fingerprint } : null;
  }

  private async user(id: string) {
    const user = await this.db.user.findUnique({ where: { id, type: 'human', deletedAt: null, lockedAt: null, mustChangePassword: false } });
    if (!user) throw new ForbiddenException('AgentWiki user unavailable');
    return user;
  }

  private async registerNewUser(centralId: string, verifiedEmail: string) {
    const email = verifiedEmail.toLowerCase();
    try {
      return await this.db.$transaction(async tx => {
        const existing = await tx.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } });
        // An existing address (including a locked or deleted account) requires
        // the original AgentWiki proof. Never derive its binding from email.
        if (existing) return (await tx.uniHubAppBinding.findUnique({
          where: { namespace_centralId: { namespace: this.client.namespace, centralId } }, select: { localId: true },
        }))?.localId ?? null;
        const user = await tx.user.create({ data: { email, name: email.split('@')[0], type: 'human',
          uniHubAppBindings: { create: { namespace: this.client.namespace, centralId } } }, select: { id: true } });
        return user.id;
      });
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
    }
    return (await this.binding(centralId))?.localId ?? null;
  }

  private binding(centralId: string) {
    return this.db.uniHubAppBinding.findUnique({ where: { namespace_centralId: { namespace: this.client.namespace, centralId } } });
  }

  private async bind(localId: string, centralId: string) {
    await this.db.uniHubAppBinding.createMany({ data: { namespace: this.client.namespace, localId, centralId }, skipDuplicates: true });
    if ((await this.binding(centralId))?.localId !== localId) throw new ConflictException('UniHub binding conflicts');
  }

  private cookieOptions() {
    return { path: '/api/auth/unihub', httpOnly: true, secure: this.client.callback.startsWith('https:'), sameSite: 'lax' as const };
  }

  private key(id: string) {
    return 'auth:unihub:app-flow:' + this.client.namespace + ':' + createHash('sha256').update(id).digest('hex');
  }

  private async save(response: Response, flow: Flow) {
    const id = secret();
    const key = this.key(id);
    const ttl = flow.stage === 'start' ? registrationTtl : confirmationTtl;
    await this.redis.setStrict(key, JSON.stringify(flow), ttl);
    response.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    response.cookie(cookie, id, { ...this.cookieOptions(), maxAge: ttl * 1000 });
    return this.destination(flow, key.slice(-64));
  }

  private destination(flow: Flow, confirmationId: string) {
    if (flow.stage === 'done') return flow.returnTo;
    if (flow.stage === 'verify') return '/unihub?entry=hub&returnTo=' + encodeURIComponent(flow.returnTo);
    if (flow.stage === 'sso') {
      const target = new URL(flow.returnTo, 'https://agentwiki.invalid');
      return target.pathname + target.search + '#aw-sso=' + confirmationId + target.hash;
    }
    return '/unihub?continue=1&flow=' + confirmationId + '&returnTo=' + encodeURIComponent(flow.returnTo);
  }

  private async read(request: Request) {
    const ids = (request.headers.cookie ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith(cookie + '='));
    const id = ids.length === 1 ? ids[0].slice(cookie.length + 1) : '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
    const key = this.key(id);
    const raw = await this.redis.getStrict(key);
    return raw ? { id: key.slice(-64), key, raw, flow: JSON.parse(raw) as Flow } : null;
  }

  private async confirmation(request: Request, id: unknown) {
    const saved = await this.read(request);
    if (!saved || saved.id !== id || (saved.flow.stage !== 'link' && saved.flow.stage !== 'sso')) throw new ConflictException('UniHub login expired');
    return { ...saved, flow: saved.flow };
  }

  private async consume(saved: { key: string; raw: string }) {
    if (!await this.redis.deleteIfValueMatches(saved.key, saved.raw)) throw new ConflictException('UniHub login expired');
  }
}
