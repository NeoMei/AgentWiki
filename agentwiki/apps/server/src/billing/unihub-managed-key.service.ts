import { HttpException, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SeamlessUniHubClient } from '../core/auth/unihub/seamless-unihub-client';
import { UniHubSessionService } from '../core/auth/unihub/unihub-session.service';
import { RedisService } from '../database/redis.service';

const MANAGED_KEY_TTL_SECONDS = 180 * 24 * 60 * 60; // 180 days sliding retention
const TASK_BILLING_SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 hours task-to-account binding
const MODELS_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_UNIHUB_CHAT_MODELS = ['deepseek-flash', 'deepseek-v4-pro'];

export interface StoredManagedKeyRecord {
  keyId: string;
  keyPrefix: string;
  accountId: string | null;
  appId?: string;
  localUserId: string;
  centralUserId: string;
  plaintextKey: string;
  updatedAt: string;
}

export interface TaskBillingSessionRecord {
  localUserId: string;
  unihubSid: string;
  accountId: string | null;
}

export interface UniHubAssistProviderConfig {
  baseURL: string;
  apiKey: string;
  models: string[];
}

export interface UniHubAssistProviderResolver {
  readonly enabled: boolean;
  resolveForUser(localUserId: string, taskId?: string): Promise<UniHubAssistProviderConfig | null>;
  invalidateKeyForUser(localUserId: string, taskId?: string): Promise<void>;
}

export class UniHubBillingException extends HttpException {
  constructor(
    message: string,
    status: number,
    readonly errorCode: string,
    readonly details?: unknown,
  ) {
    super({ statusCode: status, errorCode, message, ...(details !== undefined ? { details } : {}) }, status);
  }
}

@Injectable()
export class UniHubManagedKeyService implements UniHubAssistProviderResolver {
  private readonly inFlight = new Map<string, Promise<string>>();
  private readonly configuredModels: string[];
  private modelsCache = new Map<string, { models: string[]; expiresAt: number }>();

  constructor(
    readonly client: SeamlessUniHubClient,
    private readonly redis: RedisService,
    private readonly sessions: UniHubSessionService,
    @Optional() config?: ConfigService,
  ) {
    const rawModels = config?.get<string>('UNIHUB_ASSIST_MODELS') || '';
    const parsed = rawModels
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(s));
    this.configuredModels = parsed.length > 0 ? parsed : DEFAULT_UNIHUB_CHAT_MODELS;
  }

  get enabled(): boolean {
    return this.client.enabled;
  }

  private scopedKey(accountScope: string, localUserId: string): string {
    return `billing:unihub:managed-key:${this.client.namespace}:${accountScope}:${localUserId}`;
  }

  private latestKeyPointer(localUserId: string): string {
    return `billing:unihub:latest-key:${this.client.namespace}:${localUserId}`;
  }

  private taskSessionKey(taskId: string): string {
    return `billing:unihub:task-session:${this.client.namespace}:${taskId}`;
  }

  async bindTaskBillingSession(
    taskId: string,
    localUserId: string,
    unihubSid?: string,
  ): Promise<void> {
    if (!this.client.enabled || !taskId || !localUserId || !unihubSid) return;
    const session = await this.sessions.readSeamlessSession(unihubSid, localUserId);
    if (!session) return;
    const record: TaskBillingSessionRecord = {
      localUserId,
      unihubSid,
      accountId: session.accountId ?? null,
    };
    await this.redis.setStrict(
      this.taskSessionKey(taskId),
      this.client.sealJson(record),
      TASK_BILLING_SESSION_TTL_SECONDS,
    );
    void this.ensureManagedApiKeyForUser(localUserId, {
      unihubSid,
      accountId: session.accountId ?? null,
      strictAccount: true,
    }).catch(() => undefined);
  }

  private async readTaskBillingSession(
    taskId: string | undefined,
    localUserId: string,
  ): Promise<TaskBillingSessionRecord | null> {
    if (!taskId) return null;
    const raw = await this.redis.getStrict(this.taskSessionKey(taskId));
    const record = this.client.unsealJson<TaskBillingSessionRecord>(raw);
    if (!record || record.localUserId !== localUserId || !record.unihubSid) return null;
    return record;
  }

  async ensureManagedApiKeyForUser(
    localUserId: string,
    options: { unihubSid?: string; accountId?: string | null; strictAccount?: boolean; forceRotate?: boolean } = {},
  ): Promise<string> {
    if (!this.client.enabled) {
      throw new UniHubBillingException('UniHub 无感计费未开启', 404, 'BILLING_DISABLED');
    }

    const activeSession = options.unihubSid
      ? await this.sessions.readSeamlessSession(options.unihubSid, localUserId)
      : options.strictAccount
        ? null
        : (await this.sessions.readActiveSeamlessSessionForUser(localUserId))?.session ?? null;

    if (
      options.strictAccount
      && options.accountId
      && activeSession?.accountId
      && activeSession.accountId !== options.accountId
    ) {
      throw new UniHubBillingException('登录账户已变更，请重新发起任务', 401, 'AUTH_REQUIRED');
    }

    const resolvedAccountId = options.accountId !== undefined
      ? options.accountId
      : (activeSession?.accountId ?? null);
    const accountScope = resolvedAccountId || 'default';
    const primaryRedisKey = this.scopedKey(accountScope, localUserId);
    const latestRedisKey = this.latestKeyPointer(localUserId);

    if (!options.forceRotate) {
      const existingRaw = await this.redis.getStrict(primaryRedisKey)
        ?? (!options.strictAccount && !activeSession ? await this.redis.getStrict(latestRedisKey) : null);
      const existing = this.client.unsealJson<StoredManagedKeyRecord>(existingRaw);
      if (
        existing?.plaintextKey
        && existing.plaintextKey.startsWith('uh_live_')
        && (!existing.appId || existing.appId.trim().toLowerCase() === this.client.appId)
        && (!options.strictAccount || !resolvedAccountId || !existing.accountId || existing.accountId === resolvedAccountId)
      ) {
        return existing.plaintextKey;
      }
    }

    if (!activeSession?.accessToken) {
      throw new UniHubBillingException('登录会话已过期，请重新登录以激活 AI 计费密钥', 401, 'AUTH_REQUIRED');
    }

    const lockScope = `${accountScope}:${localUserId}`;
    const pending = this.inFlight.get(lockScope);
    if (pending) return pending;

    const task = (async () => {
      const res = await this.client.request<{
        plaintextKey?: string;
        key?: { id?: string; keyPrefix?: string; accountId?: string; appId?: string };
        error?: string;
      }>('/api/device/keys', {
        method: 'POST',
        bearer: activeSession.accessToken,
        body: { name: 'AgentWiki Managed Key' },
      });

      if (!res.ok || !res.data?.plaintextKey) {
        const upstreamError = res.data?.error || 'key_issue_failed';
        if (upstreamError === 'app_seat_required') {
          throw new UniHubBillingException(
            '企业账户需先由管理员为您分配天枢（AgentWiki）有效席位',
            403,
            'INSUFFICIENT_CREDITS',
            { upstreamError },
          );
        }
        if (upstreamError === 'free_member_token_not_allowed') {
          throw new UniHubBillingException(
            '当前企业成员未开通付费模型调用权限，请联系企业管理员升级',
            403,
            'INSUFFICIENT_CREDITS',
            { upstreamError },
          );
        }
        if (res.status === 401) {
          throw new UniHubBillingException('登录状态已失效，请重新登录', 401, 'AUTH_REQUIRED');
        }
        throw new UniHubBillingException(
          '初始化统一模型密钥失败，请稍后重试',
          res.status || 502,
          'KEY_PROVISION_FAILED',
          res.data,
        );
      }

      const plaintextKey = res.data.plaintextKey;
      const keyAppId = typeof res.data.key?.appId === 'string' && res.data.key.appId.trim()
        ? res.data.key.appId.trim().toLowerCase()
        : this.client.appId;
      if (keyAppId !== this.client.appId) {
        throw new UniHubBillingException(
          '统一模型密钥所属应用不匹配，请刷新会话后重试',
          409,
          'UNIHUB_AUTH_REQUIRED',
        );
      }
      const record: StoredManagedKeyRecord = {
        keyId: res.data.key?.id || '',
        keyPrefix: res.data.key?.keyPrefix || plaintextKey.slice(0, 16),
        accountId: res.data.key?.accountId || activeSession.accountId,
        appId: keyAppId,
        localUserId,
        centralUserId: activeSession.centralUserId,
        plaintextKey,
        updatedAt: new Date().toISOString(),
      };
      const sealed = this.client.sealJson(record);
      await this.redis.setStrict(primaryRedisKey, sealed, MANAGED_KEY_TTL_SECONDS);
      await this.redis.setStrict(latestRedisKey, sealed, MANAGED_KEY_TTL_SECONDS);
      return plaintextKey;
    })();

    this.inFlight.set(lockScope, task);
    try {
      return await task;
    } finally {
      this.inFlight.delete(lockScope);
    }
  }

  async invalidateKeyForUser(localUserId: string, taskId?: string): Promise<void> {
    if (!this.client.enabled) return;
    const pinned = await this.readTaskBillingSession(taskId, localUserId);
    if (pinned) {
      const accountScope = pinned.accountId || 'default';
      await this.redis.deleteStrict(this.scopedKey(accountScope, localUserId)).catch(() => undefined);
      return;
    }
    const active = await this.sessions.readActiveSeamlessSessionForUser(localUserId);
    const accountScope = active?.session.accountId || 'default';
    await this.redis.deleteStrict(this.scopedKey(accountScope, localUserId)).catch(() => undefined);
    await this.redis.deleteStrict(this.latestKeyPointer(localUserId)).catch(() => undefined);
  }

  async resolveForUser(localUserId: string, taskId?: string): Promise<UniHubAssistProviderConfig | null> {
    if (!this.client.enabled) return null;
    const pinned = await this.readTaskBillingSession(taskId, localUserId);
    const apiKey = await this.ensureManagedApiKeyForUser(
      localUserId,
      pinned
        ? { unihubSid: pinned.unihubSid, accountId: pinned.accountId, strictAccount: true }
        : {},
    );
    const baseURL = await this.client.resolveGatewayBaseUrl();
    const models = await this.discoverChatModels(baseURL, apiKey);
    return { baseURL, apiKey, models };
  }

  private async discoverChatModels(baseURL: string, apiKey: string): Promise<string[]> {
    const cacheKey = `${baseURL}:${apiKey.slice(0, 16)}`;
    const cached = this.modelsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.models;
    }
    try {
      const response = await fetch(`${baseURL}/models`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(4_000),
      });
      if (response.ok) {
        const payload = (await response.json().catch(() => null)) as { data?: Array<{ id?: string; capability_metadata?: { operations?: string[] } }> } | null;
        if (Array.isArray(payload?.data)) {
          const discovered = payload.data
            .filter((item) => {
              if (!item?.id || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(item.id)) return false;
              const ops = item.capability_metadata?.operations;
              if (Array.isArray(ops) && ops.length > 0) {
                return ops.includes('chat');
              }
              return !/(embedding|rerank|ocr|tts|asr|seedream|image)/i.test(item.id);
            })
            .map((item) => item.id!);
          if (discovered.length > 0) {
            // Prioritize configured preferred models first if present in catalog, then any remaining chat models.
            const ordered = [
              ...this.configuredModels.filter((id) => discovered.includes(id)),
              ...discovered.filter((id) => !this.configuredModels.includes(id)),
            ];
            this.modelsCache.set(cacheKey, { models: ordered, expiresAt: Date.now() + MODELS_CACHE_TTL_MS });
            return ordered;
          }
        }
      }
    } catch {
      // Fall back to configured default models if catalog discovery times out.
    }
    return this.configuredModels;
  }
}
