import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Crown,
  Loader2,
  QrCode,
  Receipt,
  RefreshCw,
  Sparkles,
  User,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import api from '../../api/client';
import { ModalDialog } from '../../components/ModalDialog';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { SeamlessUniHubAuthPanel } from '../auth/SeamlessUniHubAuthPanel';
import type { BillingModalTab, BillingStoreSummary } from './BillingContext';
import { QrCodeSvg } from './qrCodeSvg';

function formatMoney(minor: number, currency = 'CNY'): string {
  const num = Number(minor || 0) / 100;
  const symbol = currency === 'USD' ? '$' : '¥';
  return `${symbol}${num % 1 === 0 ? num.toFixed(0) : num.toFixed(2)}`;
}

export function formatOrderStatus(
  status?: string | null,
  grantStatus?: string | null,
  zh = true,
): { label: string; className: string } {
  const normalized = String(status || '').trim().toLowerCase();
  const normalizedGrant = String(grantStatus || '').trim().toLowerCase();
  if (normalizedGrant === 'pending' && (normalized === 'confirmed' || normalized === 'paid' || normalized === 'succeeded')) {
    return { label: zh ? '权益发放中' : 'Fulfilling', className: 'text-blue-600' };
  }
  switch (normalized) {
    case 'fulfilled':
      return { label: zh ? '已生效' : 'Fulfilled', className: 'text-emerald-600' };
    case 'confirmed':
      return { label: zh ? '已确认' : 'Confirmed', className: 'text-blue-600' };
    case 'paid':
    case 'succeeded':
    case 'completed':
      return { label: zh ? '已完成' : 'Completed', className: 'text-emerald-600' };
    case 'pending':
    case 'processing':
      return { label: zh ? '处理中' : 'Processing', className: 'text-amber-600' };
    case 'failed':
      return { label: zh ? '失败' : 'Failed', className: 'text-red-600' };
    case 'cancelled':
    case 'canceled':
      return { label: zh ? '已取消' : 'Cancelled', className: 'text-gray-500' };
    case 'refunded':
      return { label: zh ? '已退款' : 'Refunded', className: 'text-gray-500' };
    case 'chargeback':
      return { label: zh ? '已拒付' : 'Chargeback', className: 'text-red-600' };
    case 'expired':
      return { label: zh ? '已过期' : 'Expired', className: 'text-gray-500' };
    case 'active':
      return { label: zh ? '生效中' : 'Active', className: 'text-emerald-600' };
    case 'superseded':
      return { label: zh ? '已升级替换' : 'Superseded', className: 'text-gray-500' };
    default:
      return { label: zh ? '状态未知' : (status || 'Unknown'), className: 'text-gray-500' };
  }
}

export function formatActivityStatus(
  status?: string | null,
  zh = true,
): { label: string; className: string } {
  switch (String(status || '').trim().toLowerCase()) {
    case 'settled':
      return { label: zh ? '已扣费' : 'Settled', className: 'text-emerald-600' };
    case 'released':
      return { label: zh ? '已退回' : 'Released', className: 'text-gray-500' };
    case 'reserved':
      return { label: zh ? '预占中' : 'Reserved', className: 'text-amber-600' };
    case 'dispatching':
      return { label: zh ? '调度中' : 'Dispatching', className: 'text-blue-600' };
    case 'in_flight':
      return { label: zh ? '执行中' : 'In progress', className: 'text-blue-600' };
    case 'reconciling':
      return { label: zh ? '结算中' : 'Reconciling', className: 'text-blue-600' };
    case 'failed':
      return { label: zh ? '失败' : 'Failed', className: 'text-red-600' };
    case 'cancelled':
    case 'canceled':
      return { label: zh ? '已取消' : 'Cancelled', className: 'text-gray-500' };
    default:
      return { label: zh ? '处理中' : (status || 'Unknown'), className: 'text-gray-500' };
  }
}

interface PendingPurchase {
  card: any;
  isUpgrade: boolean;
  priceMinor: number;
  shortfallMinor: number;
}

function formatAmountInput(minor: number): string {
  const yuan = Math.max(1, Math.round(minor)) / 100;
  return yuan % 1 === 0 ? yuan.toFixed(0) : yuan.toFixed(2);
}

interface ActivityEntry {
  id: string;
  requestId: string;
  status: string;
  model: string;
  operation: string;
  authorizedCredits: number;
  settledCredits: number;
  createdAt: string;
}

export const BillingModal: React.FC<{
  initialTab?: BillingModalTab;
  hint?: string;
  initialStore: BillingStoreSummary | null;
  onClose: () => void;
  onStoreUpdated: (store: BillingStoreSummary) => void;
}> = ({ initialTab = 'plans', hint = '', initialStore, onClose, onStoreUpdated }) => {
  const { token, user, login } = useAuth();
  const { language } = useLanguage();
  const zh = language === 'zh-CN';

  const [tab, setTab] = useState<BillingModalTab>(initialTab);
  const [store, setStore] = useState<BillingStoreSummary | null>(initialStore);
  const [loading, setLoading] = useState(!initialStore);
  const [authRequiredError, setAuthRequiredError] = useState(false);
  const [buyingTier, setBuyingTier] = useState('');
  const [confirmingPackTier, setConfirmingPackTier] = useState<string | null>(null);
  const [fulfillingTier, setFulfillingTier] = useState('');
  const [packCooldownUntil, setPackCooldownUntil] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Top-up QR state
  const [provider, setProvider] = useState<'wechat' | 'alipay'>('wechat');
  const [amountYuan, setAmountYuan] = useState('39');
  const [creatingQr, setCreatingQr] = useState(false);
  const [activeTopup, setActiveTopup] = useState<any | null>(null);
  const [pendingPurchase, setPendingPurchase] = useState<PendingPurchase | null>(null);

  // Activity state
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(false);

  const pollTimerRef = useRef<number | null>(null);
  const fulfillTimerRef = useRef<number | null>(null);
  const initialTokenRef = useRef<string | null>(token);
  const checkoutIntentRef = useRef<{ versionId: string; tierId: string; key: string } | null>(null);
  const checkoutInFlightRef = useRef(false);
  const pendingPurchaseRef = useRef<PendingPurchase | null>(null);
  const autoCompletingRef = useRef(false);
  const qrRequestSeqRef = useRef(0);
  const needsUniHubAuth = Boolean(store?.authRequired || authRequiredError);

  const hasActivePackCooldown = Object.values(packCooldownUntil).some((until) => until > nowMs);
  useEffect(() => {
    if (!hasActivePackCooldown) return undefined;
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [hasActivePackCooldown]);

  useEffect(() => {
    pendingPurchaseRef.current = pendingPurchase;
  }, [pendingPurchase]);

  useEffect(() => () => {
    if (fulfillTimerRef.current) {
      window.clearInterval(fulfillTimerRef.current);
      fulfillTimerRef.current = null;
    }
  }, []);

  const getOrCreateCheckoutKey = (versionId: string, tierId: string): string => {
    const existing = checkoutIntentRef.current;
    if (existing && existing.versionId === versionId && existing.tierId === tierId) {
      return existing.key;
    }
    const generated = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
          const r = (Math.random() * 16) | 0;
          return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
        });
    checkoutIntentRef.current = { versionId, tierId, key: generated };
    return generated;
  };

  const loadStore = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get<BillingStoreSummary>('/billing/store');
      setStore(res.data);
      setAuthRequiredError(Boolean(res.data?.authRequired));
      if (res.data.providers?.length && !res.data.providers.includes(provider)) {
        const nextProvider = res.data.providers[0];
        if (nextProvider === 'wechat' || nextProvider === 'alipay') setProvider(nextProvider);
      }
      onStoreUpdated(res.data);
      return res.data;
    } catch (err: any) {
      if (err?.response?.data?.errorCode === 'UNIHUB_AUTH_REQUIRED') {
        setAuthRequiredError(true);
        return null;
      }
      if (!silent) {
        setError(err?.response?.data?.message || (zh ? '加载账户计费信息失败' : 'Failed to load billing information'));
      }
      return null;
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const isInitialMountWithStore = Boolean(initialStore && token === initialTokenRef.current);
    void loadStore(isInitialMountWithStore);
  }, [token]);

  useEffect(() => {
    if (tab !== 'activity' || needsUniHubAuth) return;
    setLoadingActivity(true);
    api
      .get<{ entries?: ActivityEntry[] }>('/billing/activity')
      .then((res) => setActivity(Array.isArray(res.data?.entries) ? res.data.entries : []))
      .catch((err: any) => {
        if (err?.response?.data?.errorCode === 'UNIHUB_AUTH_REQUIRED') {
          setAuthRequiredError(true);
        }
      })
      .finally(() => setLoadingActivity(false));
  }, [tab, token, needsUniHubAuth]);

  // Poll QR payment status every 3s while pending, and automatically resume after in-place re-authentication
  useEffect(() => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (!activeTopup?.id || activeTopup.status !== 'pending' || needsUniHubAuth) return;

    pollTimerRef.current = window.setInterval(async () => {
      try {
        const res = await api.get(`/billing/topups/${encodeURIComponent(activeTopup.id)}`);
        const next = res.data;
        if (next && ['succeeded', 'paid', 'credited'].includes(next.status)) {
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          setActiveTopup(next);
          await loadStore(true);
          const queued = pendingPurchaseRef.current;
          if (queued && !autoCompletingRef.current) {
            autoCompletingRef.current = true;
            const queuedName = queued.card.display?.name || queued.card.name || queued.card.tierId;
            setSuccessMsg(
              zh
                ? `支付已到账，正在自动完成「${queuedName}」${queued.isUpgrade ? '升级' : '开通'}…`
                : `Payment received. Completing "${queuedName}" automatically...`,
            );
            try {
              await handleBuyCard(queued.card, queued.isUpgrade, { skipBalanceCheck: true });
            } finally {
              autoCompletingRef.current = false;
            }
          } else {
            setSuccessMsg(
              zh
                ? `充值 ${formatMoney(next.amountMinor, store?.currency)} 已实时到账！`
                : `Top-up ${formatMoney(next.amountMinor, store?.currency)} credited!`,
            );
          }
        }
      } catch (err: any) {
        if (err?.response?.data?.errorCode === 'UNIHUB_AUTH_REQUIRED') {
          setAuthRequiredError(true);
        }
      }
    }, 3_000);

    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [activeTopup?.id, activeTopup?.status, token, needsUniHubAuth]);

  const activeSub = store?.activeSubscriptions?.[0] || null;
  const hasActiveMember = Boolean(activeSub);
  const currency = store?.currency || 'CNY';
  const isEnterpriseAccount = store?.account?.kind === 'enterprise';
  const purchaseForbidden = Boolean(isEnterpriseAccount && store?.account?.canPurchase === false);
  const rechargeForbidden = Boolean(isEnterpriseAccount && store?.account?.canRecharge === false);
  const isFreeEnterpriseMember = Boolean(isEnterpriseAccount && store?.account?.accessTier === 'free');

  const getEffectivePriceMinor = (card: any): number => {
    const rule = card?.rule || {};
    if (hasActiveMember && rule.memberPriceMinor !== undefined && rule.memberPriceMinor !== null) {
      return Number(rule.memberPriceMinor);
    }
    return Number(rule.priceMinor ?? card?.priceMinor ?? 0);
  };

  const requestTopupQr = async (targetProvider: 'wechat' | 'alipay', targetAmountYuan: number) => {
    if (!Number.isFinite(targetAmountYuan) || targetAmountYuan < 0.01 || targetAmountYuan > 50_000) {
      setError(zh ? '请输入 0.01 ~ 50,000 元之间的有效充值金额' : 'Enter a valid amount between 0.01 and 50,000');
      return;
    }
    const seq = ++qrRequestSeqRef.current;
    setCreatingQr(true);
    setError('');
    try {
      const res = await api.post('/billing/topups', {
        provider: targetProvider,
        amountYuan: targetAmountYuan,
      });
      if (seq !== qrRequestSeqRef.current) return;
      const data = res.data;
      const resolvedUrl =
        data?.checkoutSession?.codeUrl || data?.codeUrl || data?.qrCodeUrl || data?.payUrl || '';
      if (!resolvedUrl && !['succeeded', 'paid', 'credited'].includes(data?.status)) {
        setError(zh ? '支付通道未返回有效付款码，请稍后重试或切换支付方式' : 'Payment gateway did not return a valid QR code');
        return;
      }
      setActiveTopup(data);
    } catch (err: any) {
      if (seq !== qrRequestSeqRef.current) return;
      if (err?.response?.data?.errorCode === 'UNIHUB_AUTH_REQUIRED') {
        setAuthRequiredError(true);
        return;
      }
      setError(err?.response?.data?.message || (zh ? '创建支付二维码失败' : 'Failed to create payment QR code'));
    } finally {
      if (seq === qrRequestSeqRef.current) setCreatingQr(false);
    }
  };

  const startDirectPaymentForCard = (
    card: any,
    isUpgrade: boolean,
    neededMinor: number,
    availableMinor: number,
  ) => {
    const shortfallMinor = Math.max(1, Math.round(neededMinor - availableMinor));
    const shortfallStr = formatAmountInput(shortfallMinor);
    const nextPending: PendingPurchase = { card, isUpgrade, priceMinor: neededMinor, shortfallMinor };
    pendingPurchaseRef.current = nextPending;
    setPendingPurchase(nextPending);
    setAmountYuan(shortfallStr);
    setActiveTopup(null);
    setError('');
    setSuccessMsg('');
    setTab('topup');
    void requestTopupQr(provider, Number(shortfallStr));
  };

  const handleBuyCard = async (
    card: any,
    isUpgrade = false,
    options?: { skipBalanceCheck?: boolean; confirmed?: boolean },
  ) => {
    if (!store?.versionId || buyingTier || checkoutInFlightRef.current) return;
    const isCreditPack = card?.productType === 'credit_pack';
    if (isCreditPack && !options?.skipBalanceCheck && ((packCooldownUntil[card.tierId] ?? 0) > Date.now() || fulfillingTier === card.tierId)) {
      return;
    }
    setError('');
    if (!options?.skipBalanceCheck) setSuccessMsg('');

    const priceMinor = getEffectivePriceMinor(card);
    const walletMinor = Number(store.walletMinor || 0);
    const cardName = card.display?.name || card.name || card.tierId;

    if (!options?.skipBalanceCheck && walletMinor < priceMinor) {
      setConfirmingPackTier(null);
      startDirectPaymentForCard(card, isUpgrade, priceMinor, walletMinor);
      return;
    }

    if (isCreditPack && !options?.skipBalanceCheck && !options?.confirmed) {
      setConfirmingPackTier(card.tierId);
      return;
    }

    checkoutInFlightRef.current = true;
    setBuyingTier(card.tierId);
    const idempotencyKey = getOrCreateCheckoutKey(store.versionId, card.tierId);
    try {
      const res = await api.post('/billing/checkout', {
        versionId: store.versionId,
        tierId: card.tierId,
        quantity: 1,
        autoRenew: false,
        ...(isUpgrade ? { upgrade: true } : {}),
        idempotencyKey,
      });
      checkoutIntentRef.current = null;
      setConfirmingPackTier(null);
      const latestStore = res.data?.store || (await loadStore(true));
      if (res.data?.store) {
        setStore(res.data.store);
        onStoreUpdated(res.data.store);
      }
      pendingPurchaseRef.current = null;
      setPendingPurchase(null);
      setActiveTopup(null);
      setTab('plans');

      if (isCreditPack) {
        const now = Date.now();
        setNowMs(now);
        setPackCooldownUntil((prev) => ({ ...prev, [card.tierId]: now + 15_000 }));
      }

      const orderId = res.data?.order?.order?.id || res.data?.order?.id || null;
      const stillPending = Boolean(
        res.data?.fulfillmentPending
        || (orderId && latestStore?.orders?.some((o: any) => o?.id === orderId && o?.grantStatus === 'pending')),
      );

      if (stillPending) {
        setFulfillingTier(card.tierId);
        setSuccessMsg(
          zh
            ? `订单已支付，正在同步「${cardName}」套餐配额与 AI 积分…`
            : `Order paid. Syncing "${cardName}" quotas and credits...`,
        );
        if (fulfillTimerRef.current) {
          window.clearInterval(fulfillTimerRef.current);
          fulfillTimerRef.current = null;
        }
        let checks = 0;
        fulfillTimerRef.current = window.setInterval(async () => {
          checks += 1;
          const refreshed = await loadStore(true);
          const done = !orderId || !refreshed?.orders?.some((o: any) => o?.id === orderId && o?.grantStatus === 'pending');
          if (done || checks >= 10) {
            if (fulfillTimerRef.current) {
              window.clearInterval(fulfillTimerRef.current);
              fulfillTimerRef.current = null;
            }
            setFulfillingTier('');
            if (done) {
              setSuccessMsg(
                zh
                  ? `已成功${isUpgrade ? '升级至' : '开通'}「${cardName}」，套餐配额与 AI 积分已实时生效！`
                  : `${isUpgrade ? 'Upgraded to' : 'Purchased'} "${cardName}" successfully. Quotas and credits are active immediately!`,
              );
            }
          }
        }, 1_500);
      } else {
        setFulfillingTier('');
        setSuccessMsg(
          zh
            ? `已成功${isUpgrade ? '升级至' : '开通'}「${cardName}」，套餐配额与 AI 积分已实时生效！`
            : `${isUpgrade ? 'Upgraded to' : 'Purchased'} "${cardName}" successfully. Quotas and credits are active immediately!`,
        );
      }
    } catch (err: any) {
      const status = Number(err?.response?.status || 0);
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        checkoutIntentRef.current = null;
      }
      const code = err?.response?.data?.errorCode;
      if (code === 'UNIHUB_AUTH_REQUIRED') {
        setConfirmingPackTier(null);
        setAuthRequiredError(true);
        return;
      }
      if (code === 'WALLET_INSUFFICIENT_FUNDS') {
        setConfirmingPackTier(null);
        const neededMinor = Number(err?.response?.data?.details?.amountMinor ?? priceMinor);
        const availableMinor = Number(err?.response?.data?.details?.availableMinor ?? walletMinor);
        startDirectPaymentForCard(card, isUpgrade, neededMinor, availableMinor);
        return;
      }
      if (code === 'DUPLICATE_CHECKOUT_COOLDOWN') {
        setConfirmingPackTier(null);
        const retrySec = Math.max(1, Number(err?.response?.data?.details?.retryAfterSeconds) || 15);
        const now = Date.now();
        setNowMs(now);
        setPackCooldownUntil((prev) => ({ ...prev, [card.tierId]: now + retrySec * 1000 }));
      }
      setError(err?.response?.data?.message || (zh ? '购买失败，请稍后重试' : 'Purchase failed, please try again'));
    } finally {
      checkoutInFlightRef.current = false;
      setBuyingTier('');
    }
  };

  const handleCreateTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingQr) return;
    setSuccessMsg('');
    await requestTopupQr(provider, Number(amountYuan));
  };

  const qrUrl =
    activeTopup?.checkoutSession?.codeUrl ||
    activeTopup?.codeUrl ||
    activeTopup?.qrCodeUrl ||
    activeTopup?.payUrl ||
    '';
  const topupPaid = Boolean(activeTopup && ['succeeded', 'paid', 'credited'].includes(activeTopup.status));
  const prefilledEmail =
    typeof user?.email === 'string' && !user.email.endsWith('@users.unihub.internal')
      ? user.email
      : '';

  return (
    <ModalDialog
      labelledBy="agentwiki-billing-modal-title"
      onRequestClose={onClose}
      className="w-full max-w-4xl rounded-2xl border border-gray-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-100 bg-gradient-to-r from-blue-50 via-white to-indigo-50 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
            <Sparkles size={20} />
          </div>
          <div>
            <h2 id="agentwiki-billing-modal-title" className="text-lg font-bold text-gray-900">
              {zh ? '天枢 AI 套餐与积分中心' : 'AgentWiki Plans & Credits Center'}
            </h2>
            <p className="text-xs text-gray-500">
              {store?.account ? (
                <span className="inline-flex items-center gap-1">
                  {store.account.kind === 'enterprise' ? <Building2 size={12} /> : <User size={12} />}
                  {store.account.name} · {store.account.kind === 'enterprise' ? (zh ? '企业账户' : 'Enterprise') : (zh ? '个人账户' : 'Personal')}
                </span>
              ) : (
                zh ? '站内实时充值与开通，AI 写作助手额度秒级生效' : 'Instant in-app top-up and activation for AI collaboration credits'
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadStore(false)}
            disabled={loading}
            title={zh ? '刷新余额' : 'Refresh balance'}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            data-modal-autofocus
            onClick={onClose}
            aria-label={zh ? '关闭弹窗' : 'Close'}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {needsUniHubAuth ? (
        <div className="flex-1 overflow-y-auto px-6 py-6">
          <div className="mx-auto max-w-md space-y-4">
            <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-sm text-blue-900">
              <p className="font-semibold">
                {zh ? '一步验证，立即开启站内套餐、积分与扫码充值' : 'Verify once to activate in-app plans, credits & QR top-up'}
              </p>
              <p className="mt-1 text-xs text-blue-700 leading-relaxed">
                {zh
                  ? '您当前浏览器保持的是升级前登录会话。在下方输入原天枢邮箱密码或验证码完成一次验证，即可原位激活统一计费服务，现有空间与文档不会受任何影响。'
                  : 'Your browser holds a pre-upgrade session. Verify once below to activate unified billing in place without affecting your spaces or documents.'}
              </p>
            </div>
            {error ? (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}
            <SeamlessUniHubAuthPanel
              initialMode="login"
              initialEmail={prefilledEmail}
              onAuthenticated={(newToken, newUser) => {
                if (user?.id && newUser?.id && newUser.id !== user.id) {
                  void fetch('/api/auth/unihub/logout', {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${newToken}` },
                  }).catch(() => undefined);
                  setError(
                    zh
                      ? '所验证的统一账号与当前登录的天枢账号不一致。请使用当前天枢邮箱完成原位激活，或先保存编辑并退出当前账号后再切换账号。'
                      : 'The verified account does not match your signed-in AgentWiki account. Use your current AgentWiki email to activate in place, or sign out first to switch accounts.',
                  );
                  return;
                }
                setAuthRequiredError(false);
                setError('');
                login(newToken, newUser);
              }}
            />
          </div>
        </div>
      ) : (
        <>
      {/* Balance Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-gray-100 bg-gray-50/70 px-6 py-3.5">
        <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-2.5">
          <div>
            <p className="text-xs text-gray-500">{zh ? '可用 AI 积分' : 'Available Credits'}</p>
            <p className="text-lg font-bold text-blue-600">
              {store ? store.availableCredits.toLocaleString() : '—'}
            </p>
          </div>
          <Zap size={20} className="text-blue-500" />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-2.5">
          <div>
            <p className="text-xs text-gray-500">{zh ? '现金钱包余额' : 'Wallet Balance'}</p>
            <p className="text-lg font-bold text-gray-900">
              {store ? formatMoney(store.walletMinor, currency) : '—'}
            </p>
          </div>
          <Wallet size={20} className="text-emerald-600" />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-2.5">
          <div>
            <p className="text-xs text-gray-500">{zh ? '当前会员状态' : 'Membership'}</p>
            <p className="text-sm font-semibold text-gray-900 truncate max-w-[160px]">
              {hasActiveMember
                ? activeSub?.name || store?.quota?.tierName || (zh ? '会员生效中' : 'Active Plan')
                : store?.quota?.tierName || (zh ? '免费体验版' : 'Free Tier')}
            </p>
          </div>
          <Crown size={20} className={hasActiveMember ? 'text-amber-500' : 'text-gray-300'} />
        </div>
      </div>

      {/* Quota Usage Strip */}
      {store?.quota ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-b border-gray-100 bg-white px-6 py-2.5 text-xs text-gray-600">
          <span className="font-medium text-gray-800">{zh ? '当前配额用量：' : 'Plan Usage:'}</span>
          <span>
            Space <strong className="text-gray-900">{store.quota.usage.spacesCount}</strong> / {store.quota.limits.maxSpaces ?? (zh ? '不限' : '∞')}
          </span>
          <span>
            {zh ? '总文章' : 'Pages'} <strong className="text-gray-900">{store.quota.usage.totalPagesCount}</strong> / {store.quota.limits.maxTotalPages ?? (zh ? '不限' : '∞')}
          </span>
          <span>
            {zh ? '附件存储' : 'Storage'} <strong className="text-gray-900">{store.quota.usage.storageMb} MB</strong> / {store.quota.limits.maxStorageMb ? `${store.quota.limits.maxStorageMb} MB` : (zh ? '不限' : '∞')}
          </span>
          <span>
            Agent <strong className="text-gray-900">{store.quota.usage.agentsCount}</strong> / {store.quota.limits.maxAgents ?? (zh ? '不限' : '∞')}
          </span>
          {store.quota.limits.maxBandwidthGb ? (
            <span>
              {zh ? '月流量保障' : 'Bandwidth'} <strong className="text-gray-900">{store.quota.limits.maxBandwidthGb} GB</strong>/{zh ? '月' : 'mo'}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-200 bg-white px-6 pt-3">
        {([
          { id: 'plans', icon: Crown, label: zh ? '会员与积分包' : 'Plans & Packs' },
          { id: 'topup', icon: QrCode, label: zh ? '钱包扫码充值' : 'Wallet Top-up' },
          { id: 'activity', icon: Receipt, label: zh ? '订单与积分明细' : 'Orders & Usage' },
        ] as const).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => { setTab(item.id); setError(''); }}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition ${
                active
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-800'
              }`}
            >
              <Icon size={15} />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
        {hint ? (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <AlertCircle size={16} className="shrink-0" />
            <span>{hint}</span>
          </div>
        ) : null}

        {error ? (
          <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {successMsg ? (
          <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{successMsg}</span>
          </div>
        ) : null}

        {loading && !store ? (
          <div className="flex items-center justify-center py-12 text-gray-500 gap-2">
            <Loader2 size={20} className="animate-spin" />
            <span>{zh ? '加载套餐与额度中…' : 'Loading plans & credits...'}</span>
          </div>
        ) : null}

        {tab === 'plans' && store ? (
          <div className="space-y-6">
            {purchaseForbidden ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-600" />
                <span>
                  {isFreeEnterpriseMember
                    ? (zh
                        ? '当前为企业免费成员，暂不可使用企业余额采购席位或积分包。请联系企业管理员在 UniHub 企业成员管理中调整为「付费成员」并开启「购买」权限，或由管理员统一采购并分配席位。'
                        : 'Free enterprise members cannot purchase seats or credit packs using the enterprise wallet. Ask an enterprise admin in UniHub to switch you to a Paid member with Purchase permission, or assign you a seat.')
                    : (zh
                        ? '当前企业成员暂未开启采购权限。请联系企业管理员在 UniHub 企业成员管理中开启您的「购买」权限（或设为企业管理员），或由管理员直接购买并为您分配席位。'
                        : 'Your enterprise membership does not currently have purchase permission. Ask an enterprise admin in UniHub to enable Purchase permission (or promote you to Admin), or purchase and assign a seat for you.')}
                </span>
              </div>
            ) : null}
            {store.memberships.length > 0 ? (
              <div>
                <h3 className="text-sm font-semibold text-gray-900 mb-3">
                  {zh ? '会员订阅（享每月自动发放积分与加量包专享折扣）' : 'Membership Subscriptions'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {store.memberships.map((card) => {
                    const priceMinor = getEffectivePriceMinor(card);
                    const totalCredits = Number(card.rule?.baseCredits || 0) + Number(card.rule?.bonusCredits || 0);
                    const isYearly = card.rule?.billingCycle === 'yearly';
                    const isPro = String(card.tierId || '').startsWith('pro_');
                    const isCurrentPlan = Boolean(activeSub && activeSub.tierId === card.tierId);
                    const activeRank = Number(activeSub?.tierRank || 0);
                    const cardRank = Number(card.tierRank || 0);
                    const canUpgrade = Boolean(
                      activeSub && !isCurrentPlan && store.account?.kind !== 'enterprise' && cardRank > activeRank,
                    );
                    const isLowerPlan = Boolean(
                      activeSub && !isCurrentPlan && store.account?.kind !== 'enterprise' && cardRank <= activeRank,
                    );
                    return (
                      <div
                        key={card.tierId}
                        className={`flex flex-col justify-between rounded-xl border p-4 ${
                          isPro
                            ? 'border-blue-400 bg-blue-50/50 ring-1 ring-blue-200'
                            : 'border-blue-200 bg-blue-50/25'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-gray-900">{card.display?.name || card.tierId}</span>
                              {isPro ? (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                  {zh ? '主推' : 'Popular'}
                                </span>
                              ) : null}
                            </div>
                            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                              {isYearly ? (zh ? '年付省更多' : 'Yearly') : (zh ? '月付灵活' : 'Monthly')}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-gray-600">{card.display?.description}</p>
                          <p className="mt-3 text-2xl font-extrabold text-gray-900">
                            {formatMoney(priceMinor, currency)}
                            <span className="text-xs font-normal text-gray-500">
                              {isYearly ? (zh ? ' / 年' : ' / yr') : (zh ? ' / 月' : ' / mo')} · {zh ? `每月 ${totalCredits.toLocaleString()} 积分` : `${totalCredits.toLocaleString()} credits/mo`}
                            </span>
                          </p>
                          {Array.isArray(card.display?.benefits) ? (
                            <ul className="mt-3 space-y-1 text-xs text-gray-600">
                              {card.display.benefits.map((b: string, idx: number) => (
                                <li key={idx} className="flex items-start gap-1.5">
                                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-blue-600" />
                                  <span>{b}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(buyingTier) || isCurrentPlan || isLowerPlan || purchaseForbidden}
                          onClick={() => void handleBuyCard(card, canUpgrade)}
                          className={`mt-4 w-full rounded-lg py-2 text-sm font-medium transition disabled:opacity-50 ${
                            isCurrentPlan || isLowerPlan || purchaseForbidden
                              ? 'bg-gray-200 text-gray-600 cursor-not-allowed'
                              : 'bg-blue-600 text-white hover:bg-blue-700'
                          }`}
                        >
                          {buyingTier === card.tierId
                            ? (zh ? (canUpgrade ? '升级中…' : '开通中…') : (canUpgrade ? 'Upgrading...' : 'Activating...'))
                            : isCurrentPlan
                              ? (zh ? '当前生效中' : 'Current Plan')
                              : isLowerPlan
                                ? (zh ? '已享更高档位' : 'Lower Tier')
                                : purchaseForbidden
                                  ? (zh ? '需企业采购权限' : 'Purchase Permission Required')
                                  : canUpgrade
                                    ? (zh ? '立即升级（差价折算）' : 'Upgrade Now')
                                    : (zh ? '立即开通' : 'Subscribe')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {store.creditPacks.length > 0 ? (
              <div>
                <h3 className="text-sm font-semibold text-gray-900 mb-3">
                  {zh ? '按量积分包（即买即用，先到期先扣）' : 'On-Demand Credit Packs'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {store.creditPacks.map((card) => {
                    const effectiveMinor = getEffectivePriceMinor(card);
                    const standardMinor = Number(card.rule?.priceMinor ?? effectiveMinor);
                    const hasMemberDiscount = card.rule?.memberPriceMinor !== undefined && card.rule?.memberPriceMinor !== null;
                    return (
                      <div key={card.tierId} className="flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-4 hover:border-blue-300 transition">
                        <div>
                          <div className="font-semibold text-gray-900 text-sm">{card.display?.name || card.tierId}</div>
                          <p className="mt-1 text-xs text-gray-500">{card.display?.description}</p>
                          <div className="mt-3 flex items-baseline gap-2">
                            <span className="text-xl font-bold text-gray-900">{formatMoney(effectiveMinor, currency)}</span>
                            {hasActiveMember && effectiveMinor < standardMinor ? (
                              <span className="text-xs text-gray-400 line-through">{formatMoney(standardMinor, currency)}</span>
                            ) : null}
                          </div>
                          {!hasActiveMember && hasMemberDiscount ? (
                            <p className="mt-0.5 text-[11px] text-amber-700">
                              {zh
                                ? `会员专享价 ${formatMoney(Number(card.rule.memberPriceMinor), currency)}`
                                : `Member price ${formatMoney(Number(card.rule.memberPriceMinor), currency)}`}
                            </p>
                          ) : null}
                          {Array.isArray(card.display?.benefits) ? (
                            <ul className="mt-3 space-y-1 text-xs text-gray-600">
                              {card.display.benefits.map((b: string, idx: number) => (
                                <li key={idx} className="flex items-start gap-1.5">
                                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-600" />
                                  <span>{b}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                        {confirmingPackTier === card.tierId && !purchaseForbidden ? (
                          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2.5">
                            <p className="text-xs leading-relaxed text-amber-900">
                              {zh
                                ? `确认从「${store.account?.name || (isEnterpriseAccount ? '企业账户' : '个人账户')}」钱包扣除 ${formatMoney(effectiveMinor, currency)} 购买？扣款后余额 ${formatMoney(Math.max(0, Number(store.walletMinor || 0) - effectiveMinor), currency)}。`
                                : `Confirm debiting ${formatMoney(effectiveMinor, currency)} from "${store.account?.name || (isEnterpriseAccount ? 'Enterprise' : 'Personal')}" wallet? Balance after: ${formatMoney(Math.max(0, Number(store.walletMinor || 0) - effectiveMinor), currency)}.`}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={Boolean(buyingTier)}
                                onClick={() => void handleBuyCard(card, false, { confirmed: true })}
                                className="flex-1 rounded-lg bg-blue-600 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                              >
                                {buyingTier === card.tierId
                                  ? (zh ? '支付中…' : 'Paying...')
                                  : (zh ? '确认支付' : 'Confirm Payment')}
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(buyingTier)}
                                onClick={() => {
                                  setConfirmingPackTier(null);
                                  checkoutIntentRef.current = null;
                                }}
                                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                              >
                                {zh ? '取消' : 'Cancel'}
                              </button>
                            </div>
                          </div>
                        ) : (() => {
                          const cooldownSec = Math.max(0, Math.ceil(((packCooldownUntil[card.tierId] ?? 0) - nowMs) / 1000));
                          const isSyncing = fulfillingTier === card.tierId;
                          const isLocked = Boolean(buyingTier) || purchaseForbidden || isSyncing || cooldownSec > 0;
                          return (
                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => void handleBuyCard(card)}
                              className={`mt-4 w-full rounded-lg border py-2 text-sm font-medium disabled:opacity-50 ${
                                purchaseForbidden || isSyncing || cooldownSec > 0
                                  ? 'border-gray-200 bg-gray-100 text-gray-500 cursor-not-allowed'
                                  : 'border-blue-600 bg-white text-blue-600 hover:bg-blue-50'
                              }`}
                            >
                              {buyingTier === card.tierId
                                ? (zh ? '购买中…' : 'Purchasing...')
                                : isSyncing
                                  ? (zh ? '积分同步中…' : 'Syncing credits...')
                                  : cooldownSec > 0
                                    ? (zh ? `已购买（${cooldownSec}s 后可再购）` : `Purchased (${cooldownSec}s)`)
                                    : purchaseForbidden
                                      ? (zh ? '需企业采购权限' : 'Purchase Permission Required')
                                      : (zh ? '购买积分包' : 'Buy Pack')}
                            </button>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === 'topup' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <form onSubmit={handleCreateTopup} className="space-y-4">
              {rechargeForbidden ? (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0 text-amber-600" />
                  <span>
                    {zh
                      ? '当前企业成员暂未开启充值权限，请联系企业管理员在 UniHub 企业成员管理中开启「充值」权限或由管理员充值。'
                      : 'Your enterprise membership does not have top-up permission. Please contact an enterprise admin to recharge.'}
                  </span>
                </div>
              ) : null}
              {pendingPurchase ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">
                      {zh
                        ? `正在${pendingPurchase.isUpgrade ? '升级至' : '购买'}「${pendingPurchase.card.display?.name || pendingPurchase.card.tierId}」`
                        : `${pendingPurchase.isUpgrade ? 'Upgrading to' : 'Purchasing'} "${pendingPurchase.card.display?.name || pendingPurchase.card.tierId}"`}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        pendingPurchaseRef.current = null;
                        setPendingPurchase(null);
                        setActiveTopup(null);
                        setTab('plans');
                      }}
                      className="text-[11px] text-blue-700 underline hover:text-blue-900"
                    >
                      {zh ? '取消' : 'Cancel'}
                    </button>
                  </div>
                  <p className="text-blue-800/90 leading-relaxed">
                    {zh
                      ? `扫码支付差额 ${formatMoney(pendingPurchase.shortfallMinor, currency)}，付款成功后将自动完成${pendingPurchase.isUpgrade ? '升级（旧套餐剩余价值将自动折算退回钱包）' : '开通'}。`
                      : `Scan to pay the ${formatMoney(pendingPurchase.shortfallMinor, currency)} balance. Your ${pendingPurchase.isUpgrade ? 'upgrade' : 'plan'} activates automatically once confirmed.`}
                  </p>
                </div>
              ) : null}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-2">
                  {zh ? '选择支付方式' : 'Payment Method'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['wechat', 'alipay'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setProvider(p);
                        setActiveTopup(null);
                        if (pendingPurchase && !topupPaid) {
                          void requestTopupQr(p, Number(amountYuan));
                        }
                      }}
                      className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                        provider === p
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {p === 'wechat' ? (zh ? '微信支付' : 'WeChat Pay') : (zh ? '支付宝' : 'Alipay')}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-2">
                  {pendingPurchase
                    ? (zh ? '本次需支付金额（元）' : 'Amount Due (CNY)')
                    : (zh ? '充值金额（元）' : 'Top-up Amount (CNY)')}
                </label>
                {!pendingPurchase ? (
                  <div className="grid grid-cols-4 gap-2 mb-2">
                    {['15', '39', '89', '198'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => { setAmountYuan(preset); setActiveTopup(null); }}
                        className={`rounded-lg border py-1.5 text-xs font-medium ${
                          amountYuan === preset
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        ¥{preset}
                      </button>
                    ))}
                  </div>
                ) : null}
                <input
                  type="number"
                  min={0.01}
                  max={50000}
                  step="0.01"
                  value={amountYuan}
                  onChange={(e) => { setAmountYuan(e.target.value); setActiveTopup(null); }}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={creatingQr || rechargeForbidden}
                className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {creatingQr
                  ? (zh ? '生成付款码中…' : 'Generating QR Code...')
                  : rechargeForbidden
                    ? (zh ? '需企业充值权限' : 'Top-up Permission Required')
                    : activeTopup && qrUrl
                      ? (zh ? `刷新 ¥${amountYuan || 0} 付款二维码` : `Refresh ¥${amountYuan || 0} QR Code`)
                      : (zh ? `生成 ¥${amountYuan || 0} 扫码支付二维码` : `Generate ¥${amountYuan || 0} QR Code`)}
              </button>
            </form>

            <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-gray-50 p-6 text-center">
              {topupPaid ? (
                <div className="space-y-3 py-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                    {buyingTier ? <Loader2 size={24} className="animate-spin" /> : <CheckCircle2 size={26} />}
                  </div>
                  <p className="text-sm font-semibold text-gray-900">
                    {buyingTier
                      ? (zh ? '支付已到账，正在自动完成套餐开通…' : 'Payment confirmed. Activating your plan...')
                      : (zh ? '支付已实时到账，钱包余额已更新！' : 'Payment confirmed and wallet credited!')}
                  </p>
                  {pendingPurchase && !buyingTier ? (
                    <button
                      type="button"
                      onClick={() => void handleBuyCard(pendingPurchase.card, pendingPurchase.isUpgrade, { skipBalanceCheck: true })}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      {zh
                        ? `重试完成${pendingPurchase.isUpgrade ? '升级' : '购买'}「${pendingPurchase.card.display?.name || pendingPurchase.card.tierId}」`
                        : `Retry ${pendingPurchase.isUpgrade ? 'upgrade' : 'purchase'} of "${pendingPurchase.card.display?.name || pendingPurchase.card.tierId}"`}
                    </button>
                  ) : null}
                </div>
              ) : creatingQr ? (
                <div className="space-y-2.5 py-10 text-gray-500">
                  <Loader2 size={28} className="mx-auto animate-spin text-blue-600" />
                  <p className="text-xs font-medium text-gray-700">
                    {zh ? '正在生成扫码支付二维码…' : 'Generating payment QR code...'}
                  </p>
                </div>
              ) : activeTopup && qrUrl ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm inline-block">
                    <QrCodeSvg value={qrUrl} size={180} label={zh ? '扫码充值二维码' : 'Top-up QR Code'} />
                  </div>
                  <p className="text-sm font-medium text-gray-900">
                    {provider === 'wechat'
                      ? (zh ? '请使用微信扫一扫支付' : 'Scan with WeChat to pay')
                      : (zh ? '请使用支付宝扫一扫支付' : 'Scan with Alipay to pay')}
                  </p>
                  <p className="text-xs text-gray-500">
                    {pendingPurchase
                      ? (zh ? '支付成功后将自动为您完成开通，无需手动确认…' : 'Waiting for payment; your plan will activate automatically...')
                      : (zh ? '正在自动检测支付状态（每 3 秒刷新）…' : 'Waiting for payment confirmation...')}
                  </p>
                </div>
              ) : (
                <div className="text-gray-400 space-y-2 py-8">
                  <QrCode size={40} className="mx-auto opacity-60" />
                  <p className="text-xs text-gray-500">
                    {zh ? '选择金额后点击左侧按钮，即刻在当前窗口扫码支付' : 'Select an amount to generate an in-app payment QR code'}
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {tab === 'activity' ? (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 mb-2">
                {zh ? '最近套餐与积分包订单' : 'Recent Orders'}
              </h3>
              {store?.orders?.length ? (
                <div className="divide-y rounded-xl border border-gray-200 bg-white text-xs">
                  {store.orders.map((ord: any) => {
                    const orderStatus = formatOrderStatus(ord.status, ord.grantStatus, zh);
                    return (
                      <div key={ord.id} className="flex items-center justify-between px-4 py-2.5">
                        <div>
                          <p className="font-medium text-gray-900">{ord.name || ord.orderNo}</p>
                          <p className="text-gray-400">
                            {ord.createdAt ? new Date(ord.createdAt).toLocaleString(zh ? 'zh-CN' : 'en-US') : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-gray-900">{formatMoney(ord.paidMinor, currency)}</p>
                          <p className={orderStatus.className}>{orderStatus.label}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed p-4 text-xs text-gray-500">
                  {zh ? '暂无购买订单记录' : 'No purchase orders yet'}
                </p>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-gray-900 mb-2">
                {zh ? '最近 AI 模型积分消费明细' : 'Recent AI Credit Usage'}
              </h3>
              {loadingActivity ? (
                <p className="text-xs text-gray-500">{zh ? '加载消费明细…' : 'Loading usage activity...'}</p>
              ) : activity.length ? (
                <div className="divide-y rounded-xl border border-gray-200 bg-white text-xs">
                  {activity.map((item) => {
                    const activityStatus = formatActivityStatus(item.status, zh);
                    return (
                      <div key={item.id} className="flex items-center justify-between px-4 py-2.5">
                        <div>
                          <p className="font-medium text-gray-900">{item.model}</p>
                          <p className="text-gray-400">
                            {item.createdAt ? new Date(item.createdAt).toLocaleString(zh ? 'zh-CN' : 'en-US') : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-blue-600">
                            -{item.settledCredits || item.authorizedCredits} {zh ? '积分' : 'credits'}
                          </p>
                          <p className={activityStatus.className}>{activityStatus.label}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed p-4 text-xs text-gray-500">
                  {zh ? '暂无 AI 积分消费记录' : 'No AI credit usage records yet'}
                </p>
              )}
            </div>
          </div>
        ) : null}
      </div>
        </>
      )}
    </ModalDialog>
  );
};
