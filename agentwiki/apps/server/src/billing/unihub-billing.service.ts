import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { SeamlessUniHubAuthService } from '../core/auth/unihub/seamless-unihub-auth.service';
import { SeamlessUniHubClient } from '../core/auth/unihub/seamless-unihub-client';
import { UniHubSessionService } from '../core/auth/unihub/unihub-session.service';
import { UniHubBillingException, UniHubManagedKeyService } from './unihub-managed-key.service';
import { UniHubQuotaService } from './unihub-quota.service';

export function formatUnitsToCredits(unitsStr?: string | number | null): number {
  try {
    const units = BigInt(unitsStr ?? '0');
    const whole = units / 1_000_000n;
    const fraction = Number(units % 1_000_000n) / 1_000_000;
    return Number((Number(whole) + fraction).toFixed(2));
  } catch {
    return 0;
  }
}

@Injectable()
export class UniHubBillingService implements OnModuleInit {
  constructor(
    private readonly client: SeamlessUniHubClient,
    private readonly sessions: UniHubSessionService,
    private readonly managedKeys: UniHubManagedKeyService,
    private readonly seamlessAuth: SeamlessUniHubAuthService,
    @Optional() private readonly quota?: UniHubQuotaService,
  ) {}

  onModuleInit() {
    if (this.client.enabled) {
      this.seamlessAuth.registerOnSessionIssued((localUserId) => {
        void this.managedKeys.ensureManagedApiKeyForUser(localUserId).catch(() => undefined);
      });
      this.sessions.registerOnSessionHealed((localUserId) => {
        this.quota?.invalidateUser(localUserId);
        void this.managedKeys.invalidateKeyForUser(localUserId).catch(() => undefined);
      });
    }
  }

  private async tryResolveUserBearer(localUserId: string, unihubSid?: string): Promise<string | null> {
    if (!this.client.enabled) {
      throw new UniHubBillingException('当前环境未开启统一计费服务', 404, 'BILLING_DISABLED');
    }
    const session = unihubSid
      ? await this.sessions.readSeamlessSession(unihubSid, localUserId)
      : (await this.sessions.readActiveSeamlessSessionForUser(localUserId))?.session ?? null;
    return session?.accessToken || null;
  }

  private async resolveUserBearer(localUserId: string, unihubSid?: string): Promise<string> {
    const accessToken = await this.tryResolveUserBearer(localUserId, unihubSid);
    if (!accessToken) {
      throw new UniHubBillingException(
        '当前会话尚未激活统一计费凭证，请在弹窗内验证统一账号',
        409,
        'UNIHUB_AUTH_REQUIRED',
      );
    }
    return accessToken;
  }

  private async callDevice<T = any>(
    endpoint: string,
    localUserId: string,
    unihubSid: string | undefined,
    options: { method?: string; body?: unknown } = {},
  ) {
    const bearer = await this.resolveUserBearer(localUserId, unihubSid);
    const res = await this.client.request<T>(endpoint, {
      method: options.method || 'GET',
      body: options.body,
      bearer,
    });
    if (res.status === 401) {
      throw new UniHubBillingException(
        '统一计费凭证已过期，请在弹窗内重新验证统一账号',
        409,
        'UNIHUB_AUTH_REQUIRED',
      );
    }
    return res;
  }

  private emptyAuthRequiredSummary() {
    return {
      authRequired: true,
      account: null,
      currency: 'CNY',
      versionId: null,
      availableCredits: 0,
      heldCredits: 0,
      availableUnits: '0',
      walletMinor: 0,
      walletYuan: '0.00',
      walletFrozen: false,
      creditPacks: [],
      memberships: [],
      activeSubscriptions: [],
      providers: ['wechat', 'alipay'],
      orders: [],
    };
  }

  async getStoreSummary(localUserId: string, unihubSid?: string) {
    const bearer = await this.tryResolveUserBearer(localUserId, unihubSid);
    if (!bearer) {
      return this.emptyAuthRequiredSummary();
    }
    const res = await this.client.request<any>('/api/device/store', {
      method: 'GET',
      bearer,
    });
    if (res.status === 401) {
      return this.emptyAuthRequiredSummary();
    }
    if (!res.ok || !res.data) {
      throw new UniHubBillingException(
        res.data?.error || '获取账户积分与套餐信息失败',
        res.status || 502,
        'STORE_FETCH_FAILED',
      );
    }
    const storeAppId = typeof res.data?.appId === 'string' ? res.data.appId.trim().toLowerCase() : '';
    if (storeAppId && storeAppId !== this.client.appId) {
      return this.emptyAuthRequiredSummary();
    }

    // Warm up managed key asynchronously whenever a paid user opens the workspace/store.
    void this.managedKeys.ensureManagedApiKeyForUser(localUserId, { unihubSid }).catch(() => undefined);

    const d = res.data;
    const availableCredits = formatUnitsToCredits(d.credits?.availableUnits);
    const heldCredits = formatUnitsToCredits(d.credits?.heldUnits);
    const walletMinor = Number(d.wallet?.availableMinor || 0);
    const cards: any[] = Array.isArray(d.catalog?.cards) ? d.catalog.cards : [];
    const activeSubscriptions = Array.isArray(d.memberships)
      ? d.memberships.filter((m: any) => m.current)
      : [];
    const quotaState = this.quota?.primeFromActiveSubscriptions(localUserId, activeSubscriptions);
    const quotaSummary = this.quota
      ? await this.quota.getQuotaSummary(localUserId, unihubSid, quotaState).catch(() => null)
      : null;

    return {
      authRequired: false,
      account: d.account || null,
      currency: d.currency || 'CNY',
      versionId: d.catalog?.versionId || null,
      availableCredits,
      heldCredits,
      availableUnits: d.credits?.availableUnits || '0',
      walletMinor,
      walletYuan: (walletMinor / 100).toFixed(2),
      walletFrozen: Boolean(d.wallet?.frozenReason || Number(d.wallet?.arrearsMinor || 0) > 0),
      creditPacks: cards.filter((c) => c.productType === 'credit_pack'),
      memberships: cards.filter((c) => c.productType === 'membership'),
      activeSubscriptions,
      quota: quotaSummary,
      providers: Array.isArray(d.providers) && d.providers.length ? d.providers : ['wechat', 'alipay'],
      orders: Array.isArray(d.orders) ? d.orders.slice(0, 20) : [],
    };
  }

  async getQuotaSummary(localUserId: string, unihubSid?: string) {
    if (!this.quota) {
      return null;
    }
    return this.quota.getQuotaSummary(localUserId, unihubSid);
  }

  async createTopup(
    localUserId: string,
    unihubSid: string | undefined,
    input: { provider: 'wechat' | 'alipay'; amountYuan: number },
  ) {
    const amount = Number(input.amountYuan);
    if (!Number.isFinite(amount) || amount < 0.01 || amount > 50_000) {
      throw new UniHubBillingException('请输入 0.01 ~ 50,000 之间的有效充值金额', 400, 'INVALID_AMOUNT');
    }
    if (!['wechat', 'alipay'].includes(input.provider)) {
      throw new UniHubBillingException('不支持的充值支付方式', 400, 'INVALID_PROVIDER');
    }
    const amountMinor = String(Math.max(1, Math.round(amount * 100)));
    const res = await this.callDevice<any>('/api/device/topups', localUserId, unihubSid, {
      method: 'POST',
      body: {
        provider: input.provider,
        amountMinor,
        idempotencyKey: randomUUID(),
      },
    });
    if (!res.ok) {
      const code = String(res.data?.error || '');
      const messages: Record<string, string> = {
        payment_channel_disabled: '该支付渠道暂未启用，请切换其他支付方式',
        payment_provider_unconfigured: '当前环境尚未配置收款商户密钥',
        recharge_forbidden: '当前企业成员无充值权限，请联系企业管理员充值',
      };
      throw new UniHubBillingException(
        messages[code] || '创建充值订单失败，请稍后重试',
        res.status || 400,
        code.toUpperCase() || 'TOPUP_FAILED',
        res.data,
      );
    }
    const codeUrl = res.data?.checkoutSession?.codeUrl || res.data?.codeUrl || res.data?.qrCodeUrl || res.data?.payUrl || null;
    return {
      ...res.data,
      ...(codeUrl ? { codeUrl } : {}),
    };
  }

  async getTopupStatus(localUserId: string, unihubSid: string | undefined, topupId: string) {
    const res = await this.callDevice<any>(
      `/api/device/topups/${encodeURIComponent(topupId)}`,
      localUserId,
      unihubSid,
    );
    if (!res.ok) {
      throw new UniHubBillingException('查询充值状态失败', res.status || 400, 'TOPUP_STATUS_FAILED');
    }
    const codeUrl = res.data?.checkoutSession?.codeUrl || res.data?.codeUrl || res.data?.qrCodeUrl || res.data?.payUrl || null;
    return {
      ...res.data,
      ...(codeUrl ? { codeUrl } : {}),
    };
  }

  async checkoutProduct(
    localUserId: string,
    unihubSid: string | undefined,
    input: { versionId: string; tierId: string; quantity?: number; autoRenew?: boolean; upgrade?: boolean; idempotencyKey?: string },
  ) {
    if (!input.versionId || !input.tierId) {
      throw new UniHubBillingException('请选择有效的套餐或积分包', 400, 'INVALID_CHECKOUT');
    }
    const idempotencyKey = input.idempotencyKey || randomUUID();
    const quantity = Math.max(1, Math.floor(Number(input.quantity) || 1));
    const autoRenew = Boolean(input.autoRenew);

    const runUpgrade = async () => {
      const quoteRes = await this.callDevice<any>('/api/device/checkout', localUserId, unihubSid, {
        method: 'POST',
        body: {
          operation: 'quote',
          versionId: input.versionId,
          tierId: input.tierId,
          autoRenew,
        },
      });
      if (!quoteRes.ok || !quoteRes.data?.quote) {
        return quoteRes;
      }
      const { oldSubscriptionId, estimatedReturnMinor } = quoteRes.data.quote;
      return this.callDevice<any>('/api/device/checkout', localUserId, unihubSid, {
        method: 'POST',
        body: {
          versionId: input.versionId,
          tierId: input.tierId,
          quantity: 1,
          autoRenew,
          idempotencyKey,
          upgrade: {
            oldSubscriptionId,
            estimatedReturnMinor,
          },
        },
      });
    };

    let res = input.upgrade
      ? await runUpgrade()
      : await this.callDevice<any>('/api/device/checkout', localUserId, unihubSid, {
          method: 'POST',
          body: {
            versionId: input.versionId,
            tierId: input.tierId,
            quantity,
            autoRenew,
            idempotencyKey,
          },
        });

    if (!res.ok && !input.upgrade && String(res.data?.error || '') === 'subscription_active') {
      res = await runUpgrade();
    }

    if (!res.ok) {
      const code = String(res.data?.error || '');
      if (res.status === 402 || code === 'insufficient_funds') {
        throw new UniHubBillingException(
          '现金钱包余额不足，请先扫码充值至钱包后再购买套餐或积分包',
          402,
          'WALLET_INSUFFICIENT_FUNDS',
          res.data,
        );
      }
      const messages: Record<string, string> = {
        offer_changed: '套餐价格或版本已更新，请刷新后重试',
        membership_required: '该积分包仅限有效会员加购，请先开通会员或选择通用积分包',
        purchase_forbidden: '当前企业成员无采购权限，请联系企业管理员购买',
        upgrade_not_allowed: '当前仅支持升级至更高档位或由月付升级为年付',
        subscription_active: '当前已有生效中的会员套餐，如需切换更高档位请直接选择更高套餐升级',
        duplicate_checkout_cooldown: '刚刚已成功提交同款积分包订单，请勿重复点击；如需再次购买请稍后重试',
        idempotency_conflict: '本次下单请求参数与原请求不一致，请刷新页面后重试',
      };
      throw new UniHubBillingException(
        messages[code] || '购买失败，请稍后重试',
        res.status || 400,
        code.toUpperCase() || 'CHECKOUT_FAILED',
        res.data,
      );
    }

    // Ensure managed key is ready after purchase (e.g., when enterprise seat becomes active).
    void this.managedKeys.ensureManagedApiKeyForUser(localUserId, { unihubSid }).catch(() => undefined);

    // UniHub fulfills checkout entitlements asynchronously via its billing_outbox worker (~300-800ms).
    // Poll briefly so the returned store snapshot already reflects the granted subscription, quota, and credits.
    const orderId = typeof res.data?.order?.id === 'string' ? res.data.order.id : null;
    const isOrderFulfilled = (summary: Awaited<ReturnType<UniHubBillingService['getStoreSummary']>> | null) => {
      if (!summary || summary.authRequired) return true;
      if (!orderId) return true;
      const matched = Array.isArray(summary.orders)
        ? summary.orders.find((item: any) => item?.id === orderId)
        : null;
      if (!matched) return true;
      return matched.grantStatus !== 'pending';
    };

    const retryDelaysMs = [350, 500, 750, 1000, 1200];
    let store: Awaited<ReturnType<UniHubBillingService['getStoreSummary']>> | null = null;
    let fulfillmentPending = false;
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt - 1]));
      }
      this.quota?.invalidateUser(localUserId);
      store = await this.getStoreSummary(localUserId, unihubSid).catch(() => null);
      if (isOrderFulfilled(store)) {
        fulfillmentPending = false;
        break;
      }
      fulfillmentPending = true;
    }

    if (fulfillmentPending) {
      // Do not keep a pre-fulfillment Free snapshot cached while the outbox worker finishes.
      this.quota?.invalidateUser(localUserId);
    }

    return { order: res.data, store, fulfillmentPending };
  }

  async setSubscriptionAutoRenew(
    localUserId: string,
    unihubSid: string | undefined,
    subscriptionId: string,
    autoRenew: boolean,
  ) {
    const res = await this.callDevice<any>(
      `/api/device/subscriptions/${encodeURIComponent(subscriptionId)}/auto-renew`,
      localUserId,
      unihubSid,
      {
        method: 'PUT',
        body: { autoRenew: Boolean(autoRenew), idempotencyKey: randomUUID() },
      },
    );
    if (!res.ok) {
      throw new UniHubBillingException('更新自动续费设置失败', res.status || 400, 'AUTO_RENEW_FAILED');
    }
    return res.data;
  }

  async getActivity(localUserId: string, unihubSid?: string) {
    const res = await this.callDevice<any>('/api/device/activity', localUserId, unihubSid);
    if (!res.ok || !res.data) {
      throw new UniHubBillingException('获取消费明细失败', res.status || 502, 'ACTIVITY_FETCH_FAILED');
    }
    const entries = Array.isArray(res.data.entries)
      ? res.data.entries.slice(0, 50).map((item: any) => ({
          id: item.id,
          requestId: item.requestId,
          status: item.status,
          model: item.usage?.model || item.usage?.routeId || 'AI 模型调用',
          operation: item.usage?.operation || 'chat',
          authorizedCredits: formatUnitsToCredits(item.authorizedUnits),
          settledCredits: formatUnitsToCredits(item.settledUnits),
          createdAt: item.createdAt,
          settledAt: item.settledAt,
        }))
      : [];
    return {
      summary: res.data.summary || null,
      entries,
    };
  }
}
