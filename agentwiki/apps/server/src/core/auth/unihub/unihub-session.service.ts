import { randomUUID } from 'node:crypto';
import { AppLoginClient } from './app-login-client';
import { SeamlessUniHubClient } from './seamless-unihub-client';
import { RedisService } from '../../../database/redis.service';
import { ConflictException, Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import type { UniHubIdentityBinding } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { UniHubClient, UniHubRuntimeError } from './unihub-client';

const SEAMLESS_VERIFY_INTERVAL_MS = 5 * 60 * 1000;
const SEAMLESS_MAX_TTL_SECONDS = 8 * 60 * 60;

export interface SeamlessSessionRecord {
  localUserId: string;
  centralUserId: string;
  accountId: string | null;
  accessTier: string;
  accessToken: string;
  expiresAtMs: number;
  lastVerifiedAtMs: number;
  sharedDeviceGrant?: boolean;
}

@Injectable()
export class UniHubSessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly client: UniHubClient,
    @Optional() private readonly appLogin?: AppLoginClient,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly seamless?: SeamlessUniHubClient,
  ) {}

  async bind(userId: string, centralUserId: string, authVersion: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const created = await tx.uniHubIdentityBinding.createMany({
        data: { userId, centralUserId, syncedAuthVersion: authVersion },
        skipDuplicates: true,
      });
      if (created.count) return;
      const binding = await tx.uniHubIdentityBinding.findUnique({ where: { userId } });
      if (binding?.centralUserId !== centralUserId) {
        throw new ConflictException('UniHub identity binding conflicts');
      }
      await tx.uniHubIdentityBinding.updateMany({
        where: { userId, centralUserId, syncedAuthVersion: { lt: authVersion } },
        data: { syncedAuthVersion: authVersion },
      });
    });
  }

  findBinding(userId: string): Promise<UniHubIdentityBinding | null> {
    return this.prisma.uniHubIdentityBinding.findUnique({ where: { userId } });
  }

  async open(
    userId: string, centralUserId: string, sourceProofToken: string, expiresAt: number,
  ): Promise<{ sid: string; expiresAt: number }> {
    const expiry = new Date(expiresAt * 1_000);
    if (!sourceProofToken || !Number.isSafeInteger(expiresAt) ||
        !Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now()) {
      throw new UnauthorizedException('Invalid UniHub session proof');
    }
    const binding = await this.findBinding(userId);
    if (binding?.centralUserId !== centralUserId) {
      throw new UnauthorizedException('UniHub identity binding is unavailable');
    }
    const { sid } = await this.prisma.uniHubUserSession.create({
      data: { userId, centralUserId, sourceProofToken, expiresAt: expiry, generation: this.client.sessionGeneration },
      select: { sid: true },
    });
    return { sid, expiresAt };
  }

  private appSessionKey(sid: string) {
    return 'auth:unihub:app-session:' + this.appLogin?.namespace + ':' + sid;
  }

  private seamlessSessionKey(sid: string) {
    return 'auth:unihub:seamless-session:' + this.seamless?.namespace + ':' + sid;
  }

  private seamlessActiveKey(userId: string) {
    return 'auth:unihub:seamless-active:' + this.seamless?.namespace + ':' + userId;
  }

  async openAppSession(userId: string) {
    if (!this.appLogin?.enabled || !this.redis) throw new UnauthorizedException();
    const sid = 'app.' + randomUUID();
    const ttl = 8 * 60 * 60;
    await this.redis.setStrict(this.appSessionKey(sid), userId, ttl);
    return { sid, expiresAt: Math.floor(Date.now() / 1000) + ttl };
  }

  async openSeamlessSession(input: {
    localUserId: string;
    centralUserId: string;
    accountId: string | null;
    accessTier: string;
    accessToken: string;
    expiresAtMs: number;
    sharedDeviceGrant?: boolean;
  }): Promise<{ sid: string; expiresAt: number }> {
    if (!this.seamless?.enabled || !this.redis) throw new UnauthorizedException();
    const now = Date.now();
    const boundedExpiresAtMs = Math.min(
      Number.isFinite(input.expiresAtMs) && input.expiresAtMs > now
        ? input.expiresAtMs
        : now + SEAMLESS_MAX_TTL_SECONDS * 1000,
      now + SEAMLESS_MAX_TTL_SECONDS * 1000,
    );
    const ttlSeconds = Math.max(60, Math.floor((boundedExpiresAtMs - now) / 1000));
    const sid = 'seamless.' + randomUUID();
    const record: SeamlessSessionRecord = {
      ...input,
      expiresAtMs: now + ttlSeconds * 1000,
      lastVerifiedAtMs: now,
    };
    await this.redis.setStrict(this.seamlessSessionKey(sid), this.seamless.sealJson(record), ttlSeconds);
    await this.redis.setStrict(this.seamlessActiveKey(input.localUserId), sid, ttlSeconds);
    return { sid, expiresAt: Math.floor(record.expiresAtMs / 1000) };
  }

  async readSeamlessSession(sid: string, userId: string): Promise<SeamlessSessionRecord | null> {
    if (!sid.startsWith('seamless.') || !this.seamless?.enabled || !this.redis) return null;
    const raw = await this.redis.getStrict(this.seamlessSessionKey(sid));
    const record = this.seamless.unsealJson<SeamlessSessionRecord>(raw);
    if (!record || record.localUserId !== userId || record.expiresAtMs <= Date.now() || !record.accessToken) {
      return null;
    }
    return record;
  }

  async readActiveSeamlessSessionForUser(userId: string): Promise<{ sid: string; session: SeamlessSessionRecord } | null> {
    if (!this.seamless?.enabled || !this.redis) return null;
    const sid = await this.redis.getStrict(this.seamlessActiveKey(userId));
    if (!sid) return null;
    const session = await this.readSeamlessSession(sid, userId);
    if (!session) return null;
    return { sid, session };
  }

  async revoke(sid: string, userId: string): Promise<void> {
    if (sid.startsWith('seamless.')) {
      const record = await this.readSeamlessSession(sid, userId).catch(() => null);
      await this.redis?.deleteStrict(this.seamlessSessionKey(sid)).catch(() => undefined);
      await this.redis?.deleteIfValueMatches(this.seamlessActiveKey(userId), sid).catch(() => undefined);
      if (record?.accessToken && !record.sharedDeviceGrant && this.seamless) {
        await this.seamless.request('/api/device/logout', {
          method: 'POST',
          bearer: record.accessToken,
          timeoutMs: 4_000,
        }).catch(() => undefined);
      }
      return;
    }
    if (sid.startsWith('app.')) {
      await this.redis?.deleteIfValueMatches(this.appSessionKey(sid), userId);
      return;
    }
    await this.prisma.uniHubUserSession.updateMany({
      where: { sid, userId, revokedAt: null },
      data: { revokedAt: new Date(), sourceProofToken: '' },
    });
  }

  async verify(sid: string, userId: string): Promise<boolean> {
    if (sid.startsWith('seamless.')) {
      if (!this.seamless?.enabled || !this.redis) return false;
      const sessionKey = this.seamlessSessionKey(sid);
      const raw = await this.redis.getStrict(sessionKey);
      const record = this.seamless.unsealJson<SeamlessSessionRecord>(raw);
      if (!record || record.localUserId !== userId || record.expiresAtMs <= Date.now() || !record.accessToken) {
        return false;
      }
      if (Date.now() - record.lastVerifiedAtMs >= SEAMLESS_VERIFY_INTERVAL_MS) {
        try {
          const check = await this.seamless.request<{
            user?: { id: string };
            accountId?: string;
            accessTier?: string;
            expiresAt?: string;
          }>('/api/device/session', {
            method: 'GET',
            bearer: record.accessToken,
            timeoutMs: 5_000,
          });
          if (check.status === 401) {
            await this.revoke(sid, userId);
            return false;
          }
          if (check.ok && check.data?.user?.id === record.centralUserId) {
            const nextExpiryMs = check.data.expiresAt ? new Date(check.data.expiresAt).getTime() : record.expiresAtMs;
            const updated: SeamlessSessionRecord = {
              ...record,
              accountId: check.data.accountId ?? record.accountId,
              accessTier: check.data.accessTier ?? record.accessTier,
              expiresAtMs: Number.isFinite(nextExpiryMs) && nextExpiryMs > Date.now() ? nextExpiryMs : record.expiresAtMs,
              lastVerifiedAtMs: Date.now(),
            };
            const ttlSeconds = Math.max(60, Math.floor((updated.expiresAtMs - Date.now()) / 1000));
            const applied = await this.redis.setIfValueMatches(
              sessionKey,
              raw!,
              this.seamless.sealJson(updated),
              ttlSeconds,
            );
            if (!applied) {
              return (await this.readSeamlessSession(sid, userId)) !== null;
            }
            await this.redis.setIfValueMatches(this.seamlessActiveKey(userId), sid, sid, ttlSeconds);
          }
        } catch {
          // Keep unexpired session usable during transient upstream network blips, unless concurrently revoked.
          return (await this.readSeamlessSession(sid, userId)) !== null;
        }
      }
      return true;
    }
    if (sid.startsWith('app.')) {
      return this.appLogin?.enabled === true && (await this.redis?.getStrict(this.appSessionKey(sid))) === userId;
    }
    if (!this.client.allowsLocalUser(userId)) return false;
    const session = await this.prisma.uniHubUserSession.findUnique({
      where: { sid, userId, generation: this.client.sessionGeneration, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { centralUserId: true, sourceProofToken: true },
    });
    if (!session) return false;

    try {
      await this.client.request<void>('/session/verify', {
        source_proof_token: session.sourceProofToken,
        central_user_id: session.centralUserId,
      });
    } catch (error) {
      if (error instanceof UniHubRuntimeError && error.status === 403) await this.revoke(sid, userId);
      return false;
    }

    // A logout or definitive denial can land while UniHub is responding.
    const now = new Date();
    const updated = await this.prisma.uniHubUserSession.updateMany({
      where: { sid, userId, generation: this.client.sessionGeneration, revokedAt: null, expiresAt: { gt: now } },
      data: { lastVerifiedAt: now },
    });
    return updated.count === 1;
  }
}
