import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../../database/prisma.service';
import { RedisService } from '../../../database/redis.service';
import { AuditService } from '../../security/audit.service';
import { AuthService } from '../auth.service';
import { SeamlessUniHubClient } from './seamless-unihub-client';
import { UniHubSessionService } from './unihub-session.service';

const METHODS_CACHE_MS = 5 * 60 * 1000;
const FLOW_PROOF_TTL_SECONDS = 10 * 60;
const LINK_TOKEN_TTL_SECONDS = 5 * 60;
const HANDOFF_CODE_TTL_SECONDS = 30;
const MAX_LEGACY_LINK_ATTEMPTS = 5;

interface LegacyProof {
  localUserId: string;
  authVersion: number;
  email: string;
}

interface PendingLegacyLink {
  accessToken: string;
  expiresAtMs: number;
  centralUser: { id: string; name: string; email: string; phone: string };
  accountId: string | null;
  accessTier: string;
  localUserId: string;
  authVersion: number;
  attempts: number;
}

interface UniHubSessionData {
  user: { id: string; name?: string; email?: string; phone?: string };
  accountId?: string | null;
  accessTier?: string;
  expiresAt?: string;
}

const PASSWORD_ISSUE_LABELS: Record<string, string> = {
  too_short: '密码长度至少需要 8 位',
  too_long: '密码长度过长',
  letter_case_and_digit_required: '密码需包含字母与数字（或多种字符类型）',
  control_character: '密码不能包含非法控制字符',
  repeated_character: '密码不能包含过多连续重复字符',
  sequential_character: '密码不能包含 1234 / abcd 等连续字符',
  pwned: '该密码过于常见，请更换更安全的密码',
  contains_user_info: '密码不能包含手机号或邮箱等个人信息',
  restricted_word: '密码包含受限常用词，请更换',
  same_password: '新密码不能与旧密码相同',
};

export function maskPhoneDisplay(rawPhone?: string | null): string {
  if (!rawPhone) return '';
  const cleaned = String(rawPhone).trim().replace(/^\+?86/, '');
  if (/^\d{11}$/.test(cleaned)) {
    return `${cleaned.slice(0, 3)}****${cleaned.slice(7)}`;
  }
  return cleaned;
}

export function maskEmailDisplay(rawEmail?: string | null): string {
  if (!rawEmail) return '';
  return String(rawEmail).trim().replace(/^(.).*(@.+)$/u, '$1***$2');
}

@Injectable()
export class SeamlessUniHubAuthService {
  private methodsCache: { ts: number; data: any } | null = null;
  private onSessionIssuedHook?: (localUserId: string) => void;

  constructor(
    readonly client: SeamlessUniHubClient,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly auth: AuthService,
    private readonly sessions: UniHubSessionService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /** Optional hook allowing BillingService to warm up the user's managed API key asynchronously after sign-in. */
  registerOnSessionIssued(hook: (localUserId: string) => void) {
    this.onSessionIssuedHook = hook;
  }

  requireEnabled() {
    if (!this.client.enabled) {
      throw new NotFoundException('Seamless UniHub authentication is not enabled');
    }
  }

  async getMethods() {
    this.requireEnabled();
    if (this.methodsCache && Date.now() - this.methodsCache.ts < METHODS_CACHE_MS) {
      return this.methodsCache.data;
    }
    try {
      const res = await this.client.request<any>(
        `/api/device/native/methods?appId=${encodeURIComponent(this.client.appId)}`,
        { method: 'GET', timeoutMs: 8_000 },
      );
      if (res.ok && res.data) {
        // Strip external forgotPassword.url so external auth domains are never exposed to the browser.
        const sanitized = {
          signIn: res.data.signIn,
          signUp: res.data.signUp,
          forgotPassword: {
            email: Boolean(res.data.forgotPassword?.email),
            phone: Boolean(res.data.forgotPassword?.phone),
          },
          passwordPolicy: res.data.passwordPolicy ?? { minLength: 8 },
        };
        this.methodsCache = { ts: Date.now(), data: sanitized };
        return sanitized;
      }
    } catch {
      // Fall back to safe defaults if upstream is momentarily unreachable.
    }
    return {
      signIn: {
        methods: [
          { identifier: 'phone', password: false, verificationCode: true },
          { identifier: 'email', password: true, verificationCode: true },
        ],
      },
      signUp: { enabled: true, identifiers: ['phone', 'email'], password: true, verify: true },
      forgotPassword: { email: true, phone: true },
      passwordPolicy: { minLength: 8 },
    };
  }

  async loginWithPassword(
    input: { identifierType: 'email' | 'phone'; identifier: string; password: string },
    meta?: { ip?: string; userAgent?: string },
  ) {
    this.requireEnabled();
    const identifier = String(input.identifier || '').trim();
    const password = String(input.password || '');
    const identifierType = input.identifierType === 'phone' ? 'phone' : 'email';

    let res;
    try {
      res = await this.client.request<any>('/api/device/native/login', {
        method: 'POST',
        body: {
          appId: this.client.appId,
          identifierType,
          identifier,
          password,
        },
      });
    } catch {
      throw new ServiceUnavailableException('统一账号服务暂时繁忙，请稍后再试');
    }

    if (!res.ok) {
      // Smooth legacy migration: if central login returned invalid_credentials for an email,
      // check whether an unbound legacy AgentWiki user owns that email with this exact password.
      if (res.status === 401 && identifierType === 'email') {
        const legacyOutcome = await this.tryStartLegacyAccountOnboarding(identifier, password);
        if (legacyOutcome) return legacyOutcome;
      }
      this.throwTranslatedAuthError(res.status, res.data);
    }

    // Check if this password already proves ownership of an unbound local user with the same email
    // so multi-step MFA / account selection flows also auto-bind without prompting twice.
    const verifiedLegacy = identifierType === 'email'
      ? await this.verifyUnboundLegacyPassword(identifier, password)
      : null;

    if (res.data?.status === 'issued') {
      return this.finalizeIssuedSession(res.data, {
        submittedPassword: password,
        verifiedLegacyProof: verifiedLegacy,
        auditAction: 'auth.login',
        meta,
      });
    }

    if (verifiedLegacy && typeof res.data?.authorizationId === 'string') {
      await this.saveFlowProof('preverified', res.data.authorizationId, verifiedLegacy);
    }
    return this.sanitizeStepResponse(res.data);
  }

  async sendVerificationCode(input: {
    intent: 'login' | 'register' | 'forgot_password';
    identifierType: 'email' | 'phone';
    identifier: string;
    referralCode?: string;
  }) {
    this.requireEnabled();
    const referralCode = input.intent === 'register' && typeof input.referralCode === 'string'
      ? input.referralCode.trim()
      : '';
    let res;
    try {
      res = await this.client.request<any>('/api/device/native/code/send', {
        method: 'POST',
        body: {
          appId: this.client.appId,
          intent: input.intent,
          identifierType: input.identifierType,
          identifier: String(input.identifier || '').trim(),
          ...(referralCode ? { referralCode } : {}),
        },
      });
    } catch {
      throw new ServiceUnavailableException('验证码服务暂时繁忙，请稍后再试');
    }
    if (!res.ok) {
      this.throwTranslatedAuthError(res.status, res.data);
    }
    return {
      status: 'verification_required',
      verificationId: res.data.verificationId,
      intent: res.data.intent,
      identifierType: res.data.identifierType,
      requirePassword: Boolean(res.data.requirePassword),
      resendAfter: Number(res.data.resendAfter || 60),
    };
  }

  async resendVerificationCode(input: { verificationId: string }) {
    this.requireEnabled();
    let res;
    try {
      res = await this.client.request<any>('/api/device/native/code/resend', {
        method: 'POST',
        body: {
          appId: this.client.appId,
          verificationId: String(input.verificationId || '').trim(),
        },
      });
    } catch {
      throw new ServiceUnavailableException('验证码服务暂时繁忙，请稍后再试');
    }
    if (!res.ok) {
      this.throwTranslatedAuthError(res.status, res.data);
    }
    return {
      status: 'verification_required',
      verificationId: res.data.verificationId,
      resendAfter: Number(res.data.resendAfter || 60),
    };
  }

  async verifyVerificationCode(
    input: { verificationId: string; code?: string; password?: string; name?: string; referralCode?: string },
    meta?: { ip?: string; userAgent?: string },
  ) {
    this.requireEnabled();
    const verificationId = String(input.verificationId || '').trim();
    const payload: Record<string, string> = {
      appId: this.client.appId,
      verificationId,
    };
    if (input.code && input.code.trim()) payload.code = input.code.trim();
    if (input.password) payload.password = input.password;
    if (typeof input.referralCode === 'string' && input.referralCode.trim()) {
      payload.referralCode = input.referralCode.trim();
    }

    let res;
    try {
      res = await this.client.request<any>('/api/device/native/code/verify', {
        method: 'POST',
        body: payload,
      });
    } catch {
      throw new ServiceUnavailableException('验证服务暂时繁忙，请稍后再试');
    }

    if (!res.ok) {
      this.throwTranslatedAuthError(res.status, res.data);
    }

    if (res.data?.status === 'password_reset') {
      return { status: 'password_reset' };
    }

    const legacyProof = await this.consumeFlowProof('legacy-reg', verificationId);

    if (res.data?.status === 'issued') {
      const preferredName = input.name?.trim() || undefined;
      if (preferredName && res.data.accessToken) {
        void this.client.request('/api/device/profile', {
          method: 'PATCH',
          bearer: res.data.accessToken,
          body: { name: preferredName },
          timeoutMs: 4_000,
        }).catch(() => undefined);
      }
      return this.finalizeIssuedSession(res.data, {
        submittedPassword: input.password,
        verifiedLegacyProof: legacyProof,
        preferredDisplayName: preferredName,
        auditAction: input.password && !legacyProof ? 'auth.register' : 'auth.login',
        meta,
      });
    }

    if (legacyProof && typeof res.data?.authorizationId === 'string') {
      await this.saveFlowProof('preverified', res.data.authorizationId, legacyProof);
    }
    return this.sanitizeStepResponse(res.data);
  }

  async verifyMfa(
    input: { authorizationId: string; factor: 'Totp' | 'BackupCode'; code: string },
    meta?: { ip?: string; userAgent?: string },
  ) {
    this.requireEnabled();
    const authorizationId = String(input.authorizationId || '').trim();
    let res;
    try {
      res = await this.client.request<any>('/api/device/native/mfa', {
        method: 'POST',
        body: {
          appId: this.client.appId,
          authorizationId,
          factor: input.factor === 'BackupCode' ? 'BackupCode' : 'Totp',
          code: String(input.code || '').trim(),
        },
      });
    } catch {
      throw new ServiceUnavailableException('两步验证服务暂时繁忙，请稍后再试');
    }
    if (!res.ok) {
      this.throwTranslatedAuthError(res.status, res.data);
    }

    const legacyProof = await this.consumeFlowProof('preverified', authorizationId);
    if (res.data?.status === 'issued') {
      return this.finalizeIssuedSession(res.data, {
        verifiedLegacyProof: legacyProof,
        auditAction: 'auth.login',
        meta,
      });
    }
    if (legacyProof && typeof res.data?.authorizationId === 'string') {
      await this.saveFlowProof('preverified', res.data.authorizationId, legacyProof);
    }
    return this.sanitizeStepResponse(res.data);
  }

  async authorizeAccount(
    input: { authorizationId: string; accountId: string },
    meta?: { ip?: string; userAgent?: string },
  ) {
    this.requireEnabled();
    const authorizationId = String(input.authorizationId || '').trim();
    let res;
    try {
      res = await this.client.request<any>('/api/device/native/authorize', {
        method: 'POST',
        body: {
          appId: this.client.appId,
          authorizationId,
          accountId: String(input.accountId || '').trim(),
          shareProfile: true,
        },
      });
    } catch {
      throw new ServiceUnavailableException('账户授权服务暂时繁忙，请稍后再试');
    }
    if (!res.ok) {
      this.throwTranslatedAuthError(res.status, res.data);
    }

    const legacyProof = await this.consumeFlowProof('preverified', authorizationId);
    if (res.data?.status === 'issued') {
      return this.finalizeIssuedSession(res.data, {
        verifiedLegacyProof: legacyProof,
        auditAction: 'auth.login',
        meta,
      });
    }
    return this.sanitizeStepResponse(res.data);
  }

  async bindLegacyAccountWithPassword(
    input: { linkToken: string; password: string },
    meta?: { ip?: string; userAgent?: string },
  ) {
    this.requireEnabled();
    const token = String(input.linkToken || '').trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new BadRequestException('关联会话无效或已过期，请重新登录');
    }
    const key = this.linkKey(token);
    const raw = await this.redis.getStrict(key);
    const pending = this.client.unsealJson<PendingLegacyLink>(raw);
    if (!pending || pending.expiresAtMs <= Date.now()) {
      await this.redis.deleteStrict(key).catch(() => undefined);
      throw new BadRequestException('关联会话已过期，请重新登录');
    }

    const localUser = await this.prisma.user.findUnique({
      where: { id: pending.localUserId, type: 'human', deletedAt: null, lockedAt: null },
    });
    if (!localUser || !localUser.password || localUser.authVersion !== pending.authVersion) {
      await this.redis.deleteStrict(key).catch(() => undefined);
      throw new ConflictException('原天枢账号状态已变更，请重新登录');
    }

    const valid = await this.auth.validatePassword(String(input.password || ''), localUser.password);
    if (!valid) {
      const nextAttempts = pending.attempts + 1;
      if (nextAttempts >= MAX_LEGACY_LINK_ATTEMPTS) {
        await this.redis.deleteStrict(key).catch(() => undefined);
        throw new UnauthorizedException('原天枢密码错误次数过多，请重新发起登录');
      }
      await this.redis.setStrict(
        key,
        this.client.sealJson({ ...pending, attempts: nextAttempts }),
        LINK_TOKEN_TTL_SECONDS,
      );
      throw new UnauthorizedException('原天枢密码不正确，请核对后重试');
    }

    if (!await this.redis.deleteIfValueMatches(key, raw!)) {
      throw new ConflictException('该关联请求已被处理，请勿重复提交');
    }

    await this.bindUserAtomically(localUser.id, pending.centralUser.id);
    return this.issueAgentWikiSession({
      localUser,
      accessToken: pending.accessToken,
      expiresAtMs: pending.expiresAtMs,
      centralUser: pending.centralUser,
      accountId: pending.accountId,
      accessTier: pending.accessTier,
      auditAction: 'auth.login',
      meta,
    });
  }

  private async tryStartLegacyAccountOnboarding(emailInput: string, password: string) {
    const legacyProof = await this.verifyUnboundLegacyPassword(emailInput, password);
    if (!legacyProof) return null;

    let sendRes;
    try {
      sendRes = await this.client.request<any>('/api/device/native/code/send', {
        method: 'POST',
        body: {
          appId: this.client.appId,
          intent: 'register',
          identifierType: 'email',
          identifier: legacyProof.email,
        },
      });
    } catch {
      return null;
    }

    if (sendRes.status === 409 && sendRes.data?.error === 'registration_conflict') {
      throw new UnauthorizedException(
        '该邮箱已开通统一账号（密码与原天枢密码不同）。请输入统一账号密码，或切换至“邮箱验证码”登录以自动关联原天枢空间。',
      );
    }
    if (!sendRes.ok || !sendRes.data?.verificationId) {
      return null;
    }

    await this.saveFlowProof('legacy-reg', sendRes.data.verificationId, legacyProof);
    return {
      status: 'legacy_migration_verification_required',
      verificationId: sendRes.data.verificationId,
      identifierType: 'email',
      identifier: legacyProof.email,
      maskedEmail: maskEmailDisplay(legacyProof.email),
      requirePassword: Boolean(sendRes.data.requirePassword),
      resendAfter: Number(sendRes.data.resendAfter || 60),
    };
  }

  private async verifyUnboundLegacyPassword(emailInput: string, password: string): Promise<LegacyProof | null> {
    const email = emailInput.trim().toLowerCase();
    if (!email || !password) return null;
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        type: 'human',
        deletedAt: null,
        lockedAt: null,
      },
      select: { id: true, email: true, password: true, authVersion: true },
    });
    if (!user?.password) return null;
    const existingBinding = await this.prisma.uniHubAppBinding.findFirst({
      where: { namespace: { in: this.client.allNamespaces }, localId: user.id },
    });
    if (existingBinding) return null;
    const matches = await this.auth.validatePassword(password, user.password);
    if (!matches) return null;
    return { localUserId: user.id, authVersion: user.authVersion, email: user.email.toLowerCase() };
  }

  private async finalizeIssuedSession(
    issued: { accessToken: string; expiresAt?: string },
    options: {
      submittedPassword?: string;
      verifiedLegacyProof?: LegacyProof | null;
      preferredDisplayName?: string;
      auditAction: 'auth.login' | 'auth.register';
      meta?: { ip?: string; userAgent?: string };
      appId?: string;
      sharedDeviceGrant?: boolean;
    },
  ) {
    const accessToken = issued.accessToken;
    const sessRes = await this.client.request<UniHubSessionData>('/api/device/session', {
      method: 'GET',
      bearer: accessToken,
    });
    if (!sessRes.ok || !sessRes.data?.user?.id) {
      throw new BadGatewayException('获取统一账号会话信息失败，请重新登录');
    }

    const centralRaw = sessRes.data.user;
    const centralUser = {
      id: centralRaw.id,
      name: String(centralRaw.name || '').trim(),
      email: String(centralRaw.email || '').trim().toLowerCase(),
      phone: String(centralRaw.phone || '').trim(),
    };
    const expiresAtStr = sessRes.data.expiresAt || issued.expiresAt;
    const parsedExpiry = expiresAtStr ? new Date(expiresAtStr).getTime() : NaN;
    const expiresAtMs = Number.isFinite(parsedExpiry) && parsedExpiry > Date.now()
      ? parsedExpiry
      : Date.now() + 8 * 3600 * 1000;
    const accountId = sessRes.data.accountId ?? null;
    const accessTier = sessRes.data.accessTier || 'paid';

    // 1. Check existing centralId -> localId binding across canonical + legacy AppLoginClient namespaces
    const existingCentralBinding = await this.prisma.uniHubAppBinding.findFirst({
      where: { namespace: { in: this.client.allNamespaces }, centralId: centralUser.id },
    });
    if (existingCentralBinding) {
      const localUser = await this.prisma.user.findUnique({
        where: { id: existingCentralBinding.localId, type: 'human', deletedAt: null },
      });
      if (!localUser || localUser.lockedAt) {
        throw new ForbiddenException('该天枢账号已被锁定或停用');
      }
      return this.issueAgentWikiSession({
        localUser,
        accessToken,
        expiresAtMs,
        centralUser,
        accountId,
        accessTier,
        auditAction: options.auditAction,
        meta: options.meta,
        appId: options.appId,
        sharedDeviceGrant: options.sharedDeviceGrant,
      });
    }

    // 2. Pre-verified legacy proof from the exact same login/migration flow
    if (options.verifiedLegacyProof) {
      const candidate = await this.prisma.user.findUnique({
        where: { id: options.verifiedLegacyProof.localUserId, type: 'human', deletedAt: null },
      });
      if (!candidate || candidate.lockedAt || candidate.authVersion !== options.verifiedLegacyProof.authVersion) {
        throw new ConflictException('原天枢账号状态已变更，请重新登录');
      }
      await this.bindUserAtomically(candidate.id, centralUser.id);
      return this.issueAgentWikiSession({
        localUser: candidate,
        accessToken,
        expiresAtMs,
        centralUser,
        accountId,
        accessTier,
        auditAction: options.auditAction,
        meta: options.meta,
        appId: options.appId,
        sharedDeviceGrant: options.sharedDeviceGrant,
      });
    }

    // 3. Check whether an unbound local user already owns centralUser.email
    if (centralUser.email) {
      const existingEmailUser = await this.prisma.user.findFirst({
        where: { email: { equals: centralUser.email, mode: 'insensitive' } },
      });
      if (existingEmailUser) {
        if (existingEmailUser.type !== 'human' || existingEmailUser.deletedAt || existingEmailUser.lockedAt) {
          throw new ForbiddenException('该邮箱关联的天枢账号不可用');
        }
        const otherBinding = await this.prisma.uniHubAppBinding.findFirst({
          where: { namespace: { in: this.client.allNamespaces }, localId: existingEmailUser.id },
        });
        if (otherBinding && otherBinding.centralId !== centralUser.id) {
          throw new ConflictException('该天枢账号已绑定其他统一账号');
        }
        if (options.submittedPassword && existingEmailUser.password
          && await this.auth.validatePassword(options.submittedPassword, existingEmailUser.password)) {
          await this.bindUserAtomically(existingEmailUser.id, centralUser.id);
          return this.issueAgentWikiSession({
            localUser: existingEmailUser,
            accessToken,
            expiresAtMs,
            centralUser,
            accountId,
            accessTier,
            auditAction: options.auditAction,
            meta: options.meta,
            appId: options.appId,
            sharedDeviceGrant: options.sharedDeviceGrant,
          });
        }
        if (!existingEmailUser.password) {
          throw new ConflictException('该邮箱账号需通过原登录方式验证后绑定');
        }
        const linkToken = randomBytes(32).toString('base64url');
        const pendingLink: PendingLegacyLink = {
          accessToken,
          expiresAtMs,
          centralUser,
          accountId,
          accessTier,
          localUserId: existingEmailUser.id,
          authVersion: existingEmailUser.authVersion,
          attempts: 0,
        };
        await this.redis.setStrict(
          this.linkKey(linkToken),
          this.client.sealJson(pendingLink),
          LINK_TOKEN_TTL_SECONDS,
        );
        return {
          status: 'legacy_password_required',
          linkToken,
          maskedEmail: maskEmailDisplay(existingEmailUser.email),
        };
      }
    }

    // 4. Create new AgentWiki user and bind atomically
    const localEmail = centralUser.email || `unihub-${centralUser.id}@users.unihub.internal`;
    const displayName = options.preferredDisplayName
      || centralUser.name
      || maskPhoneDisplay(centralUser.phone)
      || (centralUser.email ? centralUser.email.split('@')[0] : '天枢用户');

    let createdUser;
    try {
      createdUser = await this.prisma.$transaction(async (tx) => {
        const racedBinding = await tx.uniHubAppBinding.findFirst({
          where: { namespace: { in: this.client.allNamespaces }, centralId: centralUser.id },
          include: { user: true },
        });
        if (racedBinding) return racedBinding.user;
        return tx.user.create({
          data: {
            email: localEmail,
            name: displayName,
            type: 'human',
            uniHubAppBindings: {
              create: {
                namespace: this.client.namespace,
                centralId: centralUser.id,
              },
            },
          },
        });
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        const rebound = await this.prisma.uniHubAppBinding.findFirst({
          where: { namespace: { in: this.client.allNamespaces }, centralId: centralUser.id },
          include: { user: true },
        });
        if (rebound?.user) {
          createdUser = rebound.user;
        } else {
          throw new ConflictException('账号初始化冲突，请重试登录');
        }
      } else {
        throw error;
      }
    }

    return this.issueAgentWikiSession({
      localUser: createdUser,
      accessToken,
      expiresAtMs,
      centralUser,
      accountId,
      accessTier,
      auditAction: options.auditAction,
      meta: options.meta,
      appId: options.appId,
      sharedDeviceGrant: options.sharedDeviceGrant,
    });
  }

  async startDeviceHandoff(
    input: { accessToken: string },
    meta?: { ip?: string; userAgent?: string },
  ): Promise<{ status: 'ready'; handoffCode: string; expiresIn: number } | { status: 'legacy_password_required' }> {
    this.requireEnabled();
    const sourceAccessToken = String(input.accessToken || '').trim();
    if (!sourceAccessToken) {
      throw new BadRequestException('缺少设备会话凭证');
    }
    let exchanged: Awaited<ReturnType<UniHubSessionService['exchangeBearerForThisApp']>>;
    try {
      exchanged = await this.sessions.exchangeBearerForThisApp(sourceAccessToken);
    } catch {
      throw new BadGatewayException('兑换天枢应用专属会话凭证失败，请稍后重试');
    }
    if (!exchanged.ok) {
      if (exchanged.status === 401) {
        throw new UnauthorizedException('设备会话凭证已过期，请重新登录');
      }
      throw new BadGatewayException('兑换天枢应用专属会话凭证失败，请稍后重试');
    }
    const outcome = await this.finalizeIssuedSession(
      { accessToken: exchanged.accessToken, expiresAt: exchanged.expiresAt },
      {
        auditAction: 'auth.login',
        meta,
        appId: exchanged.appId,
        sharedDeviceGrant: !exchanged.exchanged,
      },
    );
    if (!('access_token' in outcome) || outcome.status !== 'issued') {
      return { status: 'legacy_password_required' };
    }
    const handoffCode = randomBytes(32).toString('base64url');
    await this.redis.setStrict(
      this.handoffKey(handoffCode),
      this.client.sealJson({ access_token: outcome.access_token, user: outcome.user }),
      HANDOFF_CODE_TTL_SECONDS,
    );
    return {
      status: 'ready' as const,
      handoffCode,
      expiresIn: HANDOFF_CODE_TTL_SECONDS,
    };
  }

  async exchangeDeviceHandoff(input: { handoffCode: string }) {
    this.requireEnabled();
    const code = String(input.handoffCode || '').trim();
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(code)) {
      throw new UnauthorizedException('登录交接凭证无效或已过期');
    }
    const key = this.handoffKey(code);
    const raw = await this.redis.getStrict(key);
    if (!raw) {
      throw new UnauthorizedException('登录交接凭证无效或已过期');
    }
    const consumed = await this.redis.deleteIfValueMatches(key, raw);
    if (!consumed) {
      throw new UnauthorizedException('登录交接凭证已被使用或已过期');
    }
    const unsealed = this.client.unsealJson<{ access_token?: string; user?: any }>(raw);
    if (!unsealed?.access_token || !unsealed?.user?.id) {
      throw new UnauthorizedException('登录交接凭证无效');
    }
    return {
      status: 'issued' as const,
      access_token: unsealed.access_token,
      user: unsealed.user,
    };
  }

  private async bindUserAtomically(localId: string, centralId: string) {
    await this.prisma.$transaction(async (tx) => {
      const existingByLocal = await tx.uniHubAppBinding.findFirst({
        where: { namespace: { in: this.client.allNamespaces }, localId },
      });
      if (existingByLocal) {
        if (existingByLocal.centralId !== centralId) {
          throw new ConflictException('该天枢账号已关联其他统一账号');
        }
        return;
      }
      const existingByCentral = await tx.uniHubAppBinding.findFirst({
        where: { namespace: { in: this.client.allNamespaces }, centralId },
      });
      if (existingByCentral) {
        if (existingByCentral.localId !== localId) {
          throw new ConflictException('该统一账号已关联其他天枢账号');
        }
        return;
      }
      await tx.uniHubAppBinding.create({
        data: { namespace: this.client.namespace, localId, centralId },
      });
    });
  }

  private async issueAgentWikiSession(params: {
    localUser: {
      id: string;
      email: string;
      name: string | null;
      avatarUrl?: string | null;
      type: string;
      platformRole: string;
      authVersion: number;
      mustChangePassword: boolean;
    };
    accessToken: string;
    expiresAtMs: number;
    centralUser: { id: string; name: string; email: string; phone: string };
    accountId: string | null;
    accessTier: string;
    auditAction: 'auth.login' | 'auth.register';
    meta?: { ip?: string; userAgent?: string };
    appId?: string;
    sharedDeviceGrant?: boolean;
  }) {
    const { localUser, accessToken, expiresAtMs, centralUser, accountId, accessTier, appId, sharedDeviceGrant } = params;
    const session = await this.sessions.openSeamlessSession({
      localUserId: localUser.id,
      centralUserId: centralUser.id,
      accountId,
      accessTier,
      accessToken,
      expiresAtMs,
      appId: appId ?? this.client.appId,
      ...(sharedDeviceGrant ? { sharedDeviceGrant: true } : {}),
    });
    const jwtToken = this.auth.signToken(
      {
        id: localUser.id,
        email: localUser.email,
        type: localUser.type,
        platformRole: localUser.platformRole,
        authVersion: localUser.authVersion,
        mustChangePassword: localUser.mustChangePassword,
      },
      session,
    );

    if (this.audit) {
      await this.audit.record({
        action: params.auditAction,
        outcome: 'success',
        actorUserId: localUser.id,
        ipAddress: params.meta?.ip,
        userAgent: params.meta?.userAgent,
        metadata: { source: 'unihub_seamless', centralUserId: centralUser.id, accountId },
      }).catch(() => undefined);
    }

    if (this.onSessionIssuedHook) {
      try {
        this.onSessionIssuedHook(localUser.id);
      } catch {
        // Non-blocking background key warm-up.
      }
    }

    const publicEmail = localUser.email.endsWith('@users.unihub.internal')
      ? (centralUser.email || '')
      : localUser.email;

    return {
      status: 'issued',
      access_token: jwtToken,
      user: {
        id: localUser.id,
        email: publicEmail || localUser.email,
        name: localUser.name || centralUser.name || maskPhoneDisplay(centralUser.phone) || '天枢用户',
        avatarUrl: localUser.avatarUrl ?? null,
        phone: maskPhoneDisplay(centralUser.phone),
        type: localUser.type,
        platformRole: localUser.platformRole,
        mustChangePassword: localUser.mustChangePassword,
        authSource: 'unihub',
        accountId,
        accessTier,
      },
    };
  }

  private sanitizeStepResponse(data: any) {
    if (data?.status === 'account_required') {
      return {
        status: 'account_required',
        authorizationId: data.authorizationId,
        accounts: (data.accounts || []).map((a: any) => ({
          id: a.id,
          name: a.name,
          kind: a.kind,
        })),
      };
    }
    if (data?.status === 'mfa_required') {
      return {
        status: 'mfa_required',
        authorizationId: data.authorizationId,
        factors: Array.isArray(data.factors) && data.factors.length ? data.factors : ['Totp'],
      };
    }
    throw new BadGatewayException('未知的认证响应状态，请重试');
  }

  private throwTranslatedAuthError(status: number, body: any): never {
    const code = String(body?.error || '');
    if (code === 'invalid_password') {
      const issues: string[] = Array.isArray(body?.password_issues) ? body.password_issues : [];
      const labels = issues.map((item) => PASSWORD_ISSUE_LABELS[item] || item);
      const message = labels.length
        ? `密码不符合安全要求：${labels.join('；')}`
        : '密码强度不足，请输入至少 8 位包含字母和数字的安全密码';
      throw new HttpException(
        {
          statusCode: 422,
          errorCode: 'INVALID_PASSWORD',
          message,
          passwordIssues: issues,
          codeVerified: Boolean(body?.codeVerified),
        },
        422,
      );
    }

    const messageMap: Record<string, { status: number; message: string }> = {
      invalid_credentials: { status: 401, message: '账号或密码不正确，请检查后重试' },
      invalid_verification_code: { status: 422, message: '验证码不正确，请核对后重试' },
      verification_code_invalid: { status: 422, message: '验证码不正确，请核对后重试' },
      verification_code_expired: { status: 422, message: '验证码已过期，请重新获取' },
      interaction_required: { status: 409, message: '当前验证会话已过期，请重新获取验证码或重新发起操作' },
      registration_conflict: { status: 409, message: '该手机号或邮箱已注册，请直接登录' },
      account_exists: { status: 409, message: '该手机号或邮箱已注册，请直接登录' },
      identifier_already_exists: { status: 409, message: '该手机号或邮箱已注册，请直接登录' },
      user_already_exists: { status: 409, message: '该账号已存在，请直接登录' },
      user_not_found: { status: 404, message: '未找到该手机号或邮箱对应的账号，请先注册' },
      invalid_identifier: { status: 400, message: '手机号或邮箱格式不正确' },
      invalid_referral_code: { status: 422, message: '邀请码无效或已停用，请核对后重试（若无邀请码请留空）' },
      invalid_request: { status: 400, message: '请求参数格式有误，请检查输入后重试' },
      rate_limited: { status: 429, message: `操作过于频繁，请 ${Number(body?.retry_after || 60)} 秒后再试` },
    };

    const mapped = messageMap[code];
    if (mapped) {
      throw new HttpException(
        {
          statusCode: mapped.status,
          errorCode: code.toUpperCase(),
          message: mapped.message,
          ...(body?.retry_after ? { retryAfter: Number(body.retry_after) } : {}),
        },
        mapped.status,
      );
    }

    const fallbackStatus = status >= 400 && status < 600 ? status : 502;
    const fallbackMessage = status === 429
      ? '请求过于频繁，请稍后再试'
      : status >= 500
        ? '统一账号服务暂时不可用，请稍后再试'
        : '认证未完成，请检查输入后重试';
    throw new HttpException({ statusCode: fallbackStatus, message: fallbackMessage }, fallbackStatus);
  }

  private flowProofKey(kind: 'legacy-reg' | 'preverified', id: string) {
    return `auth:unihub:seamless:${kind}:${this.client.namespace}:${id}`;
  }

  private linkKey(token: string) {
    return `auth:unihub:seamless:link:${this.client.namespace}:${token}`;
  }

  private handoffKey(code: string) {
    return `auth:unihub:seamless:handoff:${this.client.namespace}:${code}`;
  }

  private async saveFlowProof(kind: 'legacy-reg' | 'preverified', id: string, proof: LegacyProof) {
    if (!id) return;
    await this.redis.setStrict(this.flowProofKey(kind, id), this.client.sealJson(proof), FLOW_PROOF_TTL_SECONDS);
  }

  private async consumeFlowProof(kind: 'legacy-reg' | 'preverified', id: string): Promise<LegacyProof | null> {
    if (!id) return null;
    const key = this.flowProofKey(kind, id);
    const raw = await this.redis.getStrict(key);
    if (!raw) return null;
    await this.redis.deleteIfValueMatches(key, raw).catch(() => undefined);
    return this.client.unsealJson<LegacyProof>(raw);
  }
}
