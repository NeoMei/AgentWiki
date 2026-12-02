import { BadGatewayException, BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';

export interface AppLoginIdentity {
  userId: string;
  localUserId?: string;
  registrationEmail?: string;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AppLoginClient {
  readonly enabled: boolean;
  readonly namespace: string;
  readonly origin: string;
  readonly callback: string;
  private readonly appId: string;
  private readonly secret: string;

  constructor(config: ConfigService) {
    this.enabled = config.get('UNIHUB_APP_LOGIN_ENABLED') === 'true';
    this.origin = config.get<string>('UNIHUB_APP_ORIGIN') ?? '';
    this.callback = config.get<string>('UNIHUB_APP_CALLBACK') ?? '';
    this.appId = config.get<string>('UNIHUB_APP_ID') ?? '';
    this.secret = config.get<string>('UNIHUB_APP_SECRET') ?? '';
    this.namespace = createHash('sha256').update(JSON.stringify([this.origin, this.appId])).digest('hex');
    if (!this.enabled) return;
    for (const [value, pathname] of [[this.origin, '/'], [this.callback, '/api/auth/unihub/callback']]) {
      const url = new URL(value);
      if (url.pathname !== pathname || url.search || url.hash || url.username || url.password ||
          !(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))) {
        throw new Error('Invalid UniHub app login URL');
      }
    }
    if (!uuid.test(this.appId) || !this.secret || config.get('UNIHUB_IDENTITY_ENABLED') === 'true') {
      throw new Error('Invalid UniHub app login configuration');
    }
  }

  loginURL(state: string): string {
    const target = new URL('/login', this.origin);
    target.search = new URLSearchParams({ app_id: this.appId, redirect_uri: this.callback, state }).toString();
    return target.href;
  }

  async exchange(code: unknown): Promise<AppLoginIdentity> {
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw new BadRequestException('Invalid UniHub code');
    let response: Response;
    try {
      response = await fetch(new URL('/api/apps/login/exchange', this.origin), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(this.appId + ':' + this.secret).toString('base64') },
        body: JSON.stringify({ code, redirectUri: this.callback }),
      });
    } catch {
      throw new ServiceUnavailableException('UniHub login service unavailable');
    }
    if (response.status === 400) throw new BadRequestException('Expired UniHub code');
    if (!response.ok) throw new BadGatewayException('UniHub login unavailable');
    const result = await response.json().catch(() => null) as AppLoginIdentity | null;
    if (!result || !uuid.test(result.userId) || (result.registrationEmail !== undefined &&
        (typeof result.registrationEmail !== 'string' || result.registrationEmail.length > 254 || !isEmail(result.registrationEmail))) || (result.localUserId !== undefined &&
        (typeof result.localUserId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(result.localUserId)))) {
      throw new BadGatewayException('Invalid UniHub identity');
    }
    return result;
  }
}
