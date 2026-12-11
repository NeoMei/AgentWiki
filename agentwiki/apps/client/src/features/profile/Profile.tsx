import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/client';
import { apiErrorCode, apiErrorMessage } from '../../api/error-message';
import { useAuth } from '../../context/AuthContext';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Bot,
  Calendar,
  Camera,
  Check,
  Copy,
  Crown,
  Database,
  FileText,
  FolderKanban,
  Gauge,
  Key,
  Mail,
  Receipt,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { ModalDialog } from '../../components/ModalDialog';
import { UserAvatar } from '../../components/UserAvatar';
import { AvatarEditorModal } from './AvatarEditorModal';
import { AgentStatusBadge, type AgentConnectionStatus } from '../agent/AgentStatusBadge';
import { uniHubRedirectUrl } from '../auth/unihubNavigation';
import { useUniHubStatus } from '../auth/useUniHubStatus';
import { useBilling } from '../billing/BillingContext';

interface OwnedAgent extends AgentConnectionStatus {
  id: string;
  name: string;
  description?: string | null;
  grants?: Array<{ id: string }>;
}

function progressPercent(used: number, limit: number | null): number {
  if (limit === null || limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

function progressBarTone(percent: number): string {
  if (percent >= 95) return 'bg-red-500';
  if (percent >= 80) return 'bg-amber-500';
  return 'bg-blue-600';
}

export const Profile: React.FC = () => {
  const { token, user, login } = useAuth();
  const uniHubStatus = useUniHubStatus(token, Boolean(token));
  const { store: billingStore, openBillingModal } = useBilling();
  const consoleUrl = uniHubStatus?.bound && uniHubRedirectUrl(uniHubStatus.consoleUrl);
  const { language, t } = useLanguage();
  const zh = language === 'zh-CN';
  const [formData, setFormData] = useState({ name: '', email: '' });
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatarUrl ?? null);
  const [showAvatarEditor, setShowAvatarEditor] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Personal access token state
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const [revealedKey, setRevealedKey] = useState<{ ownerId: string; value: string } | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyLoading, setKeyLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [idCopied, setIdCopied] = useState(false);
  const [showKeyConfirm, setShowKeyConfirm] = useState(false);
  const [showRevokeConfirm, setShowRevokeConfirm] = useState(false);
  const [agents, setAgents] = useState<OwnedAgent[]>([]);
  const copyKeyRef = useRef<HTMLButtonElement>(null);
  const visibleApiKey = revealedKey?.ownerId === user?.id ? revealedKey?.value : undefined;
  // The profile response only includes unrevoked keys.
  const shouldConfirmKey = hasApiKey !== false || agents.length > 0;

  const fetchProfile = async () => {
    try {
      const [res, agentsRes] = await Promise.all([
        api.get('/users/me'),
        api.get<OwnedAgent[]>('/agents'),
      ]);
      const loadedAvatarUrl = res.data.avatarUrl ?? null;
      setFormData({ name: res.data.name || '', email: res.data.email || '' });
      setAvatarUrl(loadedAvatarUrl);
      setHasApiKey((res.data.apiKeys || []).length > 0);
      setAgents(Array.isArray(agentsRes.data) ? agentsRes.data : []);
      if (token && user && (user.avatarUrl ?? null) !== loadedAvatarUrl) {
        login(token, {
          ...user,
          name: res.data.name ?? user.name,
          email: res.data.email ?? user.email,
          avatarUrl: loadedAvatarUrl,
        });
      }
    } catch (err: any) {
      setError(err.response?.data?.message || t('profile.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  useEffect(() => {
    setRevealedKey(null);
    setKeyError(null);
    setCopied(false);
  }, [user?.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return;
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await api.patch('/users/' + (user?.id || ''), {
        name: formData.name,
        email: formData.email,
      });
      if (user) {
        login(token || localStorage.getItem('token') || '', {
          ...user,
          name: res.data.name,
          email: res.data.email,
          avatarUrl: res.data.avatarUrl !== undefined ? res.data.avatarUrl : avatarUrl,
        });
      }
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err: any) {
      setError(err.response?.data?.message || t('profile.updateFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAvatar = async (nextAvatarUrl: string | null) => {
    if (!user?.id) return;
    setError(null);
    setSuccess(false);
    const res = await api.patch('/users/' + user.id, {
      avatarUrl: nextAvatarUrl,
    });
    const updatedAvatarUrl = res.data?.avatarUrl ?? null;
    setAvatarUrl(updatedAvatarUrl);
    login(token || localStorage.getItem('token') || '', {
      ...user,
      name: res.data?.name ?? user.name,
      email: res.data?.email ?? user.email,
      avatarUrl: updatedAvatarUrl,
    });
    setSuccess(true);
    setTimeout(() => setSuccess(false), 3000);
  };

  const handleGenerateKey = async () => {
    if (!user) return;
    setKeyLoading(true);
    setError(null);
    setKeyError(null);
    try {
      const res = await api.post('/users/me/api-key');
      setCopied(false);
      setRevealedKey({ ownerId: user.id, value: res.data.apiKey });
      setHasApiKey(true);
      setShowKeyConfirm(false);
      setShowRevokeConfirm(false);
      if (shouldConfirmKey) {
        const response = await api.get<OwnedAgent[]>('/agents').catch(() => null);
        if (Array.isArray(response?.data)) setAgents(response.data);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || t('profile.generateFailed'));
    } finally {
      setKeyLoading(false);
    }
  };

  const handleRevealKey = async () => {
    if (!user) return;
    setKeyLoading(true);
    setKeyError(null);
    setCopied(false);
    try {
      const { data } = await api.get<{ apiKey: string }>('/users/me/api-key');
      setRevealedKey({ ownerId: user.id, value: data.apiKey });
    } catch (reason) {
      setKeyError(apiErrorCode(reason) === 'PERSONAL_TOKEN_LEGACY'
        ? t('profile.tokenLegacy')
        : apiErrorMessage(reason, t, 'profile.revealFailed'));
    } finally {
      setKeyLoading(false);
    }
  };

  const requestKey = () => {
    if (shouldConfirmKey) {
      setError(null);
      setShowKeyConfirm(true);
    } else {
      void handleGenerateKey();
    }
  };

  const handleRevokeKey = async () => {
    setKeyLoading(true);
    setError(null);
    setKeyError(null);
    try {
      await api.delete('/users/me/api-key');
      setHasApiKey(false);
      setRevealedKey(null);
      setShowRevokeConfirm(false);
    } catch (err: any) {
      setError(err.response?.data?.message || t('profile.revokeFailed'));
    } finally {
      setKeyLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!visibleApiKey) return;
    setKeyError(null);
    try {
      await navigator.clipboard.writeText(visibleApiKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setKeyError(t('profile.copyFailed'));
    }
  };

  const handleCopyUserId = async () => {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setIdCopied(true);
      setTimeout(() => setIdCopied(false), 1800);
    } catch {
      // Ignore clipboard unavailability for convenience copy button.
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto py-16 text-center text-sm text-gray-500">
        {t('common.loading')}
      </div>
    );
  }

  const activeSub = billingStore?.activeSubscriptions?.[0] || null;
  const quota = billingStore?.quota || null;
  const isPaidMember = Boolean(activeSub);
  const activeTierLabel = activeSub?.name || quota?.tierName || (zh ? '免费体验版' : 'Free Tier');
  const periodEndText = activeSub?.periodEnd
    ? new Date(activeSub.periodEnd).toLocaleDateString(zh ? 'zh-CN' : 'en-US')
    : null;

  const quotaCards = quota
    ? [
        {
          key: 'spaces',
          icon: FolderKanban,
          label: zh ? 'Space 空间' : 'Spaces',
          used: quota.usage.spacesCount,
          limit: quota.limits.maxSpaces,
          display: `${quota.usage.spacesCount} / ${quota.limits.maxSpaces ?? (zh ? '不限' : '∞')}`,
        },
        {
          key: 'pages',
          icon: FileText,
          label: zh ? '总文章数' : 'Total Pages',
          used: quota.usage.totalPagesCount,
          limit: quota.limits.maxTotalPages,
          display: `${quota.usage.totalPagesCount} / ${quota.limits.maxTotalPages ?? (zh ? '不限' : '∞')}`,
          sub: quota.limits.maxPagesPerSpace
            ? (zh ? `单 Space 上限 ${quota.limits.maxPagesPerSpace} 篇` : `${quota.limits.maxPagesPerSpace} / space`)
            : (zh ? '不限单 Space 篇数' : 'Unlimited per space'),
        },
        {
          key: 'storage',
          icon: Database,
          label: zh ? '附件存储' : 'Attachments',
          used: quota.usage.storageMb,
          limit: quota.limits.maxStorageMb,
          display: `${quota.usage.storageMb} MB / ${quota.limits.maxStorageMb ? `${quota.limits.maxStorageMb} MB` : (zh ? '不限' : '∞')}`,
          sub: quota.limits.maxFileMb
            ? (zh ? `单文件 ≤ ${quota.limits.maxFileMb} MB` : `Max ${quota.limits.maxFileMb} MB/file`)
            : undefined,
        },
        {
          key: 'agents',
          icon: Gauge,
          label: zh ? 'Agent 与带宽' : 'Agents & Traffic',
          used: quota.usage.agentsCount,
          limit: quota.limits.maxAgents,
          display: `${quota.usage.agentsCount} / ${quota.limits.maxAgents ?? (zh ? '不限' : '∞')}`,
          sub: quota.limits.maxBandwidthGb
            ? (zh
                ? `本月已用流量 ${quota.usage.bandwidthUsedGb ?? 0} / ${quota.limits.maxBandwidthGb} GB`
                : `Traffic ${quota.usage.bandwidthUsedGb ?? 0} / ${quota.limits.maxBandwidthGb} GB/mo`)
            : undefined,
        },
      ]
    : [];

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-8">
      {/* Top Page Header */}
      <div className="flex flex-col gap-4 border-b border-gray-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-blue-600 transition mb-2"
          >
            <ArrowLeft size={14} />
            <span>{t('search.back')}</span>
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">{t('profile.title')}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {zh
              ? '统一管理个人资料、天枢套餐与配额用量、已授权智能体以及 API 访问凭证'
              : 'Manage your profile, subscription quotas, connected agents, and personal API access tokens'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/guide/obsidian"
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 shadow-xs hover:border-blue-300 hover:text-blue-600 transition"
          >
            {t('nav.obsidian')} →
          </Link>
          {uniHubStatus?.enabled && !uniHubStatus?.seamless ? (
            <>
              {consoleUrl ? (
                <a
                  href={consoleUrl}
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-blue-600 hover:border-blue-300 hover:bg-blue-50/40 transition"
                >
                  {t('unihub.open')}
                  <ArrowUpRight size={13} />
                </a>
              ) : (
                <Link
                  to="/unihub?entry=hub"
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-blue-600 hover:border-blue-300 hover:bg-blue-50/40 transition"
                >
                  {t('unihub.open')}
                </Link>
              )}
              <Link
                to="/unihub"
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-blue-600 hover:border-blue-300 hover:bg-blue-50/40 transition"
              >
                {t('unihub.manage')}
              </Link>
            </>
          ) : null}
        </div>
      </div>

      {/* Global Alerts */}
      {error && !showKeyConfirm ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{error}</span>
          </span>
          <button type="button" onClick={() => setError(null)} className="rounded p-1 hover:bg-red-100">
            <X size={15} />
          </button>
        </div>
      ) : null}
      {success ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
        >
          <Check size={16} className="shrink-0" />
          <span>{t('profile.updated')}</span>
        </div>
      ) : null}

      {/* Full-Width Billing, Subscription & Quota Overview */}
      {uniHubStatus?.seamless ? (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-gray-100 bg-gradient-to-r from-blue-50/70 via-white to-white px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
                  <Sparkles size={16} />
                </span>
                <h2 className="text-base font-semibold tracking-tight text-gray-900">
                  {zh ? 'AI 套餐、配额与钱包中心' : 'AI Plans, Quotas & Wallet'}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    isPaidMember
                      ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'
                      : 'bg-gray-100 text-gray-700 ring-1 ring-gray-200/80'
                  }`}
                >
                  <Crown size={12} className={isPaidMember ? 'text-blue-600' : 'text-gray-500'} />
                  {activeTierLabel}
                </span>
                {billingStore?.account ? (
                  <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-600">
                    {billingStore.account.kind === 'enterprise'
                      ? (zh ? '企业账户' : 'Enterprise')
                      : (zh ? '个人账户' : 'Personal')}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-gray-500">
                {billingStore && !billingStore.authRequired
                  ? periodEndText
                    ? (zh ? `当前订阅有效期至 ${periodEndText}，AI 写作助手与知识检索额度自动托管计费` : `Active until ${periodEndText}. AI assistant and semantic search usage is billed automatically.`)
                    : (zh ? '当前为免费体验方案，可随时升级 Plus / Pro 扩展 Space、文章容量、存储带宽与每月 AI 积分' : 'Currently on Free Tier. Upgrade to Plus or Pro anytime for more spaces, storage, bandwidth, and monthly AI credits.')
                  : (zh ? '站内管理天枢 Plus / Pro 会员、按量积分包与扫码充值，AI 写作助手自动托管计费' : 'Manage memberships, credit packs, and QR wallet top-ups directly in AgentWiki')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openBillingModal({ tab: 'plans' })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-blue-700 transition"
              >
                <Crown size={15} />
                {isPaidMember
                  ? (zh ? '升级套餐 / 买积分' : 'Upgrade / Buy Credits')
                  : (zh ? '开通套餐 / 购买积分' : 'Plans & Packs')}
              </button>
              <button
                type="button"
                onClick={() => openBillingModal({ tab: 'topup' })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:border-blue-300 hover:text-blue-600 transition"
              >
                <Wallet size={15} />
                {zh ? '扫码充值钱包' : 'Top up Wallet'}
              </button>
              <button
                type="button"
                onClick={() => openBillingModal({ tab: 'activity' })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition"
              >
                <Receipt size={15} />
                {zh ? '消费明细' : 'Usage'}
              </button>
            </div>
          </div>

          {billingStore && !billingStore.authRequired ? (
            <div className="divide-y divide-gray-100">
              {/* Primary Balance KPI Row */}
              <div className="grid grid-cols-1 divide-y divide-gray-100 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="flex items-center justify-between px-6 py-4">
                  <div>
                    <p className="text-xs font-medium text-gray-500">{zh ? '可用 AI 积分' : 'Available Credits'}</p>
                    <p className="mt-1 text-2xl font-bold tracking-tight text-gray-900 tabular-nums">
                      {billingStore.availableCredits.toLocaleString()}
                    </p>
                    {billingStore.heldCredits > 0 ? (
                      <p className="mt-0.5 text-[11px] text-gray-400">
                        {zh ? `进行中任务预占 ${billingStore.heldCredits.toLocaleString()}` : `${billingStore.heldCredits.toLocaleString()} held`}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-gray-400">
                        {zh ? '用于 AI 写作助手与向量检索' : 'For AI assist & semantic search'}
                      </p>
                    )}
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                    <Zap size={18} />
                  </div>
                </div>

                <div className="flex items-center justify-between px-6 py-4">
                  <div>
                    <p className="text-xs font-medium text-gray-500">{zh ? '现金钱包余额' : 'Wallet Balance'}</p>
                    <p className="mt-1 text-2xl font-bold tracking-tight text-gray-900 tabular-nums">
                      {billingStore.currency === 'USD' ? `$${billingStore.walletYuan}` : `¥${billingStore.walletYuan}`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-400">
                      {zh ? '支持微信 / 支付宝扫码即时入账' : 'Instant WeChat / Alipay QR top-up'}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200/80 bg-gray-50 text-gray-600">
                    <Wallet size={18} />
                  </div>
                </div>

                <div className="flex items-center justify-between px-6 py-4">
                  <div>
                    <p className="text-xs font-medium text-gray-500">{zh ? '当前生效套餐' : 'Active Plan'}</p>
                    <p className="mt-1 text-lg font-bold text-gray-900 truncate max-w-[200px]">
                      {activeTierLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-400">
                      {periodEndText
                        ? (zh ? `有效期至 ${periodEndText}` : `Renews / ends ${periodEndText}`)
                        : (zh ? '按量体验 · 随时可升级' : 'Free plan · upgrade anytime')}
                    </p>
                  </div>
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                      isPaidMember
                        ? 'border-blue-100 bg-blue-50 text-blue-600'
                        : 'border-gray-200/80 bg-gray-50 text-gray-500'
                    }`}
                  >
                    <Crown size={18} />
                  </div>
                </div>
              </div>

              {/* 4-Column Quota Usage Meters */}
              {quotaCards.length > 0 ? (
                <div className="grid grid-cols-1 gap-3.5 bg-gray-50/70 px-6 py-4 sm:grid-cols-2 lg:grid-cols-4">
                  {quotaCards.map((item) => {
                    const Icon = item.icon;
                    const pct = progressPercent(item.used, item.limit);
                    return (
                      <div key={item.key} className="rounded-xl border border-gray-200/80 bg-white p-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1.5 font-medium text-gray-600">
                            <Icon size={14} className="text-gray-400" />
                            {item.label}
                          </span>
                          <span className="font-semibold text-gray-900 tabular-nums">{item.display}</span>
                        </div>
                        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                          <div
                            className={`h-full rounded-full transition-all ${
                              item.limit === null ? 'w-1/4 bg-blue-300' : progressBarTone(pct)
                            }`}
                            style={item.limit === null ? undefined : { width: `${Math.max(pct, item.used > 0 ? 4 : 0)}%` }}
                          />
                        </div>
                        {item.sub ? (
                          <p className="mt-2 text-[11px] text-gray-400">{item.sub}</p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Main 2-Column Responsive Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Sidebar Column: Identity Summary & Account Metadata */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setShowAvatarEditor(true)}
                aria-label={zh ? '修改头像' : 'Change avatar'}
                title={zh ? '点击修改头像' : 'Click to change avatar'}
                className="group relative shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:ring-offset-2"
              >
                <UserAvatar name={formData.name} email={formData.email} avatarUrl={avatarUrl} size="lg" />
                <span className="absolute inset-0 flex items-center justify-center rounded-full bg-gray-900/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                  <Camera size={18} />
                </span>
                <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-xs transition group-hover:bg-blue-700">
                  <Camera size={11} />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-lg font-bold text-gray-900">
                  {formData.name || t('profile.unnamed')}
                </h2>
                <p className="truncate text-sm text-gray-500">{formData.email}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                    <UserIcon size={11} />
                    {t('profile.human')}
                  </span>
                  {uniHubStatus?.seamless ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                      <ShieldCheck size={11} />
                      UniHub
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <dl className="mt-6 space-y-3 border-t border-gray-100 pt-5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="inline-flex items-center gap-1.5 text-gray-500">
                  <Mail size={13} />
                  <span>{zh ? '账号类型' : 'Account'}</span>
                </dt>
                <dd className="font-medium text-gray-800">{t('profile.accountType')}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="inline-flex items-center gap-1.5 text-gray-500">
                  <Bot size={13} />
                  <span>{zh ? '已创建智能体' : 'Owned Agents'}</span>
                </dt>
                <dd className="font-semibold text-gray-800 tabular-nums">{agents.length}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="inline-flex items-center gap-1.5 text-gray-500">
                  <Key size={13} />
                  <span>{zh ? '个人访问令牌' : 'Personal Key'}</span>
                </dt>
                <dd>
                  {hasApiKey ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                      <Check size={11} />
                      {t('profile.tokenActive')}
                    </span>
                  ) : (
                    <span className="text-gray-400">{zh ? '未生成' : 'Not issued'}</span>
                  )}
                </dd>
              </div>
              <div className="pt-2 border-t border-gray-100">
                <dt className="inline-flex items-center gap-1.5 text-gray-500 mb-1">
                  <Calendar size={13} />
                  <span>{t('profile.userId', { id: user?.id || '' })}</span>
                </dt>
                {user?.id ? (
                  <dd className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-2.5 py-1.5 font-mono text-[11px] text-gray-600">
                    <span className="truncate">{user.id}</span>
                    <button
                      type="button"
                      onClick={handleCopyUserId}
                      className="shrink-0 rounded p-1 text-gray-400 hover:bg-white hover:text-gray-700"
                      title={t('profile.copy')}
                    >
                      {idCopied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    </button>
                  </dd>
                ) : null}
              </div>
            </dl>
          </div>
        </aside>

        {/* Right Main Content Column: Settings, Agents, Personal API Token */}
        <div className="space-y-6 lg:col-span-8">
          {/* Card 1: Basic Profile Information */}
          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-gray-900">
                  {zh ? '基本资料' : 'Basic Profile'}
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  {zh ? '更新在协作空间与修订历史中显示的头像、昵称和联系邮箱' : 'Update your avatar, display name, and email shown across spaces and revision history'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAvatarEditor(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:border-blue-300 hover:text-blue-600 transition"
              >
                <Camera size={14} />
                {zh ? '修改头像' : 'Change avatar'}
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="grid grid-cols-1 gap-4 px-6 py-5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">
                    {t('common.name')}
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full rounded-lg border border-gray-300 px-3.5 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">
                    {t('common.email')}
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full rounded-lg border border-gray-300 px-3.5 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    required
                  />
                </div>
              </div>
              <div className="flex items-center justify-end border-t border-gray-100 bg-gray-50/70 px-6 py-3.5">
                <button
                  type="submit"
                  disabled={saving || !formData.name.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 transition"
                >
                  <Save size={15} />
                  {saving ? t('common.saving') : t('profile.saveChanges')}
                </button>
              </div>
            </form>
          </section>

          {/* Card 2: My Agents */}
          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-6 py-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
                  <Bot size={18} className="text-blue-600" />
                  <span>{t('profile.myAgents')}</span>
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600 tabular-nums">
                    {agents.length}
                  </span>
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">{t('profile.myAgentsHelp')}</p>
              </div>
              <Link
                to="/agents"
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-600 hover:border-blue-300 hover:bg-blue-50/40 transition"
              >
                {t('profile.manageAgents')}
              </Link>
            </div>

            <div className="p-6">
              {agents.length ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {agents.map((agent) => (
                    <Link
                      key={agent.id}
                      to={`/agents/${agent.id}`}
                      className="group flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3.5 hover:border-blue-300 hover:bg-blue-50/20 transition"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-700 group-hover:bg-blue-50 group-hover:text-blue-600 transition">
                        <Bot size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-gray-900">{agent.name}</p>
                        <p className="truncate text-xs text-gray-500">
                          {agent.description || t('common.noDescription')}
                        </p>
                      </div>
                      <AgentStatusBadge agent={agent} />
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50/60 px-6 py-8 text-center">
                  <Bot size={24} className="text-gray-300 mb-2" />
                  <p className="text-sm text-gray-500">{t('profile.noAgents')}</p>
                </div>
              )}
            </div>
          </section>

          {/* Card 3: Personal Access Token Management */}
          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-6 py-4">
              <div className="flex items-center gap-2">
                <Key size={18} className="text-gray-700" />
                <h2 className="text-base font-semibold text-gray-900">{t('profile.personalToken')}</h2>
              </div>
              {hasApiKey ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  <Check size={12} />
                  {t('profile.tokenActive')}
                </span>
              ) : null}
            </div>

            <div className="p-6 space-y-4">
              <p className="rounded-xl border border-gray-200/80 bg-gray-50 px-4 py-3 text-xs leading-relaxed text-gray-600">
                {t('profile.tokenHelp')}
              </p>

              {keyError ? (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {keyError}
                </p>
              ) : null}

              {visibleApiKey ? (
                <div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <p className="mb-2 text-xs font-medium text-emerald-800">
                      {t('profile.tokenVisible')}
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 break-all rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-xs text-gray-900">
                        {visibleApiKey}
                      </code>
                      <button
                        type="button"
                        ref={copyKeyRef}
                        onClick={handleCopy}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 transition"
                        title={t('profile.copy')}
                      >
                        {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                        {t('profile.copy')}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRevealedKey(null);
                      setKeyError(null);
                    }}
                    className="mt-2.5 text-xs font-medium text-gray-500 hover:text-gray-800"
                  >
                    {t('profile.hideToken')}
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  {hasApiKey ? (
                    <>
                      <button
                        type="button"
                        onClick={handleRevealKey}
                        disabled={keyLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition"
                      >
                        <Key size={15} />
                        {t('profile.reveal')}
                      </button>
                      <button
                        type="button"
                        onClick={requestKey}
                        disabled={keyLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-50 transition"
                      >
                        <RefreshCw size={14} />
                        {keyLoading ? t('profile.working') : t('profile.regenerate')}
                      </button>
                      {!showRevokeConfirm ? (
                        <button
                          type="button"
                          disabled={keyLoading}
                          onClick={() => setShowRevokeConfirm(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3.5 py-2 text-sm font-medium text-red-600 hover:bg-red-100 transition"
                        >
                          <Trash2 size={14} />
                          {t('profile.revoke')}
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3 py-1.5">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                            <AlertTriangle size={14} />
                            {t('profile.confirm')}
                          </span>
                          <button
                            type="button"
                            onClick={handleRevokeKey}
                            disabled={keyLoading}
                            className="rounded-md bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            {keyLoading ? t('profile.revoking') : t('profile.yesRevoke')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowRevokeConfirm(false)}
                            className="rounded-md px-2.5 py-1 text-xs text-gray-600 hover:bg-white"
                          >
                            {t('common.cancel')}
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={requestKey}
                      disabled={keyLoading}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 transition"
                    >
                      <Key size={16} />
                      {keyLoading ? t('profile.generating') : t('profile.generate')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {showAvatarEditor ? (
        <AvatarEditorModal
          name={formData.name}
          email={formData.email}
          currentAvatarUrl={avatarUrl}
          zh={zh}
          onSave={handleSaveAvatar}
          onClose={() => setShowAvatarEditor(false)}
        />
      ) : null}

      {showKeyConfirm ? (
        <ModalDialog
          labelledBy="generate-api-key-title"
          closeDisabled={keyLoading}
          onRequestClose={() => setShowKeyConfirm(false)}
          fallbackFocusRef={copyKeyRef}
          className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-xl"
        >
          <h2 id="generate-api-key-title" className="text-lg font-semibold text-gray-900">
            {t(hasApiKey ? 'profile.regenerateTitle' : 'profile.generate')}
          </h2>
          <p id="generate-api-key-warning" className="mt-3 text-sm leading-relaxed text-gray-600">
            {t(hasApiKey ? 'profile.regenerateWarning' : 'profile.generateWarning')}
          </p>
          {error ? <p role="alert" className="mt-3 text-sm text-red-600">{error}</p> : null}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              data-modal-autofocus
              disabled={keyLoading}
              onClick={() => setShowKeyConfirm(false)}
              className="rounded-lg border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              aria-describedby="generate-api-key-warning"
              disabled={keyLoading}
              onClick={handleGenerateKey}
              className="rounded-lg bg-red-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {t(keyLoading ? 'profile.working' : hasApiKey ? 'profile.yesRegenerate' : 'profile.yesGenerate')}
            </button>
          </div>
        </ModalDialog>
      ) : null}
    </div>
  );
};
