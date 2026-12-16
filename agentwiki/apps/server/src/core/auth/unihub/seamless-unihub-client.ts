import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GATEWAY_CACHE_TTL_MS = 5 * 60 * 1000;

export interface UniHubApiResponse<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
}

@Injectable()
export class SeamlessUniHubClient {
  readonly enabled: boolean;
  readonly internalUrl: string;
  readonly publicOrigin: string;
  readonly appId: string;
  readonly namespace: string;
  readonly allNamespaces: string[];
  private readonly configuredGatewayUrl: string;
  private readonly encryptionKey: Buffer;
  private gatewayCache: { baseUrl: string; expiresAt: number } | null = null;

  constructor(config: ConfigService) {
    this.enabled = config.get<string>('UNIHUB_SEAMLESS_ENABLED') === 'true';
    const rawPublicConfig = config.get<string>('UNIHUB_PUBLIC_ORIGIN') ?? '';
    const rawAppOriginConfig = config.get<string>('UNIHUB_APP_ORIGIN') ?? '';
    const rawAppIdConfig = config.get<string>('UNIHUB_APP_ID') ?? '';
    const rawInternal = (
      config.get<string>('UNIHUB_INTERNAL_URL')
      || rawPublicConfig
      || rawAppOriginConfig
      || 'http://127.0.0.1:14000'
    ).trim();
    const rawPublic = (
      rawPublicConfig
      || rawAppOriginConfig
      || rawInternal
    ).trim();
    this.appId = rawAppIdConfig.trim().toLowerCase();
    this.configuredGatewayUrl = (config.get<string>('UNIHUB_GATEWAY_URL') || '').trim().replace(/\/+$/, '');

    let normalizedInternal = rawInternal.replace(/\/+$/, '');
    let normalizedPublic = rawPublic.replace(/\/+$/, '');
    if (this.enabled) {
      if (config.get<string>('UNIHUB_APP_LOGIN_ENABLED') === 'true'
        || config.get<string>('UNIHUB_IDENTITY_ENABLED') === 'true') {
        throw new Error('UNIHUB_SEAMLESS_ENABLED cannot be combined with UNIHUB_APP_LOGIN_ENABLED or UNIHUB_IDENTITY_ENABLED');
      }
      if (!UUID_PATTERN.test(this.appId)) {
        throw new Error('UNIHUB_APP_ID must be a valid UUID when UNIHUB_SEAMLESS_ENABLED=true');
      }
      normalizedInternal = SeamlessUniHubClient.validateOriginUrl(rawInternal, 'UNIHUB_INTERNAL_URL');
      normalizedPublic = SeamlessUniHubClient.validateOriginUrl(rawPublic, 'UNIHUB_PUBLIC_ORIGIN');
    } else {
      try {
        normalizedPublic = new URL(rawPublic).origin;
      } catch {
        // Leave placeholder value when disabled.
      }
    }

    this.internalUrl = normalizedInternal;
    this.publicOrigin = normalizedPublic;
    // Canonical namespace plus legacy AppLoginClient origin/casing variants so existing UniHubAppBinding rows remain valid.
    this.namespace = createHash('sha256')
      .update(JSON.stringify([this.publicOrigin, this.appId]))
      .digest('hex');

    const originVariants = Array.from(
      new Set([
        this.publicOrigin,
        `${this.publicOrigin}/`,
        rawPublicConfig,
        rawPublicConfig.trim(),
        rawAppOriginConfig,
        rawAppOriginConfig.trim(),
      ].filter(Boolean)),
    );
    const appIdVariants = Array.from(
      new Set([
        this.appId,
        this.appId.toUpperCase(),
        rawAppIdConfig,
        rawAppIdConfig.trim(),
      ].filter(Boolean)),
    );
    const namespaces = new Set<string>([this.namespace]);
    for (const originVariant of originVariants) {
      for (const appIdVariant of appIdVariants) {
        namespaces.add(
          createHash('sha256')
            .update(JSON.stringify([originVariant, appIdVariant]))
            .digest('hex'),
        );
      }
    }
    this.allNamespaces = Array.from(namespaces);

    const keySeed = (
      config.get<string>('UNIHUB_MANAGED_KEY_SECRET')
      || `unihub-seamless:${config.get<string>('JWT_SECRET') || 'dev-secret'}:${this.appId}`
    );
    this.encryptionKey = createHash('sha256').update(keySeed).digest();
  }

  private static validateOriginUrl(raw: string, envName: string): string {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error(`${envName} must be a valid http(s) URL`);
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error(`${envName} must be a clean http(s) origin URL`);
    }
    return parsed.origin;
  }

  sealJson(payload: unknown): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]).toString('base64url');
  }

  unsealJson<T = any>(encoded: string | null | undefined): T | null {
    if (!encoded || typeof encoded !== 'string') return null;
    try {
      const buf = Buffer.from(encoded, 'base64url');
      if (buf.length < 29) return null;
      const iv = buf.subarray(0, 12);
      const tag = buf.subarray(12, 28);
      const body = buf.subarray(28);
      const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
      decipher.setAuthTag(tag);
      const json = Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
      return JSON.parse(json) as T;
    } catch {
      return null;
    }
  }

  async request<T = any>(
    endpoint: string,
    options: { method?: string; body?: unknown; bearer?: string; timeoutMs?: number } = {},
  ): Promise<UniHubApiResponse<T>> {
    const { method = 'GET', body, bearer, timeoutMs = 15_000 } = options;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (bearer) headers.Authorization = `Bearer ${bearer}`;

    const response = await fetch(`${this.internalUrl}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status === 204) {
      return { ok: true, status: 204, data: null };
    }
    const text = await response.text();
    let parsed: any = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { raw: text };
      }
    }
    return { ok: response.ok, status: response.status, data: parsed as T };
  }

  async resolveGatewayBaseUrl(): Promise<string> {
    if (this.configuredGatewayUrl) {
      return this.configuredGatewayUrl.endsWith('/v1')
        ? this.configuredGatewayUrl
        : `${this.configuredGatewayUrl}/v1`;
    }
    if (this.gatewayCache && this.gatewayCache.expiresAt > Date.now()) {
      return this.gatewayCache.baseUrl;
    }
    try {
      const res = await this.request<{ origin?: string }>('/api/public/gateway-endpoint', {
        method: 'GET',
        timeoutMs: 5_000,
      });
      if (res.ok && typeof res.data?.origin === 'string' && res.data.origin.trim()) {
        const origin = new URL(res.data.origin.trim()).origin;
        const baseUrl = `${origin}/v1`;
        this.gatewayCache = { baseUrl, expiresAt: Date.now() + GATEWAY_CACHE_TTL_MS };
        return baseUrl;
      }
    } catch {
      // Fall back below if discovery endpoint is temporarily unreachable.
    }
    return 'https://llmrouter.quukk.com/v1';
  }
}
