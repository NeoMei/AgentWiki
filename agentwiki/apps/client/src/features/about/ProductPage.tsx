import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { safeNativeReturnTo } from '../../App';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Lock, Play, ShieldCheck, Terminal } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { BrandMark } from '../../components/BrandMark';
import { GlobalNavigation } from '../../components/GlobalNavigation';
import { safeReturnTo } from '../auth/safeReturnTo';
import {
  safeUniHubEntryHref,
  safeUniHubReturnTo,
  uniHubEntryHref,
  uniHubOriginalLoginHref,
  uniHubStartHref,
} from '../auth/unihubNavigation';
import { useUniHubStatus } from '../auth/useUniHubStatus';
import { SeamlessUniHubAuthPanel } from '../auth/SeamlessUniHubAuthPanel';
import { apiErrorMessage } from '../../api/error-message';
import { authEmailError, type AuthEmailError } from '../auth/auth-email-error';
import { authFormError } from '../auth/auth-form-validation';
import { ProductWorkbenchDemo } from './ProductWorkbenchDemo';
import { ProductMcpStage } from './ProductMcpStage';
import { ProductBentoSection } from './ProductBentoSection';
import { ProductFaqSection } from './ProductFaqSection';

const authInputClass = (error: string | null) =>
  `w-full rounded-xl border bg-[#fafcff] px-3.5 py-2.5 text-sm text-[#0f1c2e] placeholder-[#8696a9] transition focus:bg-white focus:outline-none focus:ring-2 ${
    error
      ? 'border-red-500 focus:border-red-500 focus:ring-red-500/15'
      : 'border-[#d8e1ee] focus:border-[#155dfc] focus:ring-[#155dfc]/15'
  }`;

const ENDLESS_KNOT_PATHS = [
  'M 133.8 128.85 L 171.49 166.54 A 36.5 36.5 0 0 0 223.11 166.54 L 235.83 153.81 A 36.5 36.5 0 0 0 235.83 102.19 L 223.11 89.46 A 36.5 36.5 0 0 0 171.49 89.46 L 158.55 102.4 A 1.2 1.2 0 0 0 158.55 104.1 L 176.65 122.2 A 1.2 1.2 0 0 0 178.35 122.2 L 191.29 109.26 A 8.5 8.5 0 0 1 203.31 109.26 L 216.03 121.99 A 8.5 8.5 0 0 1 216.03 134.01 L 203.31 146.74 A 8.5 8.5 0 0 1 191.29 146.74 L 153.6 109.05 A 1.2 1.2 0 0 0 151.9 109.05 L 133.8 127.15 A 1.2 1.2 0 0 0 133.8 128.85 Z',
  'M 127.15 133.8 L 89.46 171.49 A 36.5 36.5 0 0 0 89.46 223.11 L 102.19 235.83 A 36.5 36.5 0 0 0 153.81 235.83 L 166.54 223.11 A 36.5 36.5 0 0 0 166.54 171.49 L 153.6 158.55 A 1.2 1.2 0 0 0 151.9 158.55 L 133.8 176.65 A 1.2 1.2 0 0 0 133.8 178.35 L 146.74 191.29 A 8.5 8.5 0 0 1 146.74 203.31 L 134.01 216.03 A 8.5 8.5 0 0 1 121.99 216.03 L 109.26 203.31 A 8.5 8.5 0 0 1 109.26 191.29 L 146.95 153.6 A 1.2 1.2 0 0 0 146.95 151.9 L 128.85 133.8 A 1.2 1.2 0 0 0 127.15 133.8 Z',
  'M 122.2 127.15 L 84.51 89.46 A 36.5 36.5 0 0 0 32.89 89.46 L 20.17 102.19 A 36.5 36.5 0 0 0 20.17 153.81 L 32.89 166.54 A 36.5 36.5 0 0 0 84.51 166.54 L 97.45 153.6 A 1.2 1.2 0 0 0 97.45 151.9 L 79.35 133.8 A 1.2 1.2 0 0 0 77.65 133.8 L 64.71 146.74 A 8.5 8.5 0 0 1 52.69 146.74 L 39.97 134.01 A 8.5 8.5 0 0 1 39.97 121.99 L 52.69 109.26 A 8.5 8.5 0 0 1 64.71 109.26 L 102.4 146.95 A 1.2 1.2 0 0 0 104.1 146.95 L 122.2 128.85 A 1.2 1.2 0 0 0 122.2 127.15 Z',
  'M 128.85 122.2 L 166.54 84.51 A 36.5 36.5 0 0 0 166.54 32.89 L 153.81 20.17 A 36.5 36.5 0 0 0 102.19 20.17 L 89.46 32.89 A 36.5 36.5 0 0 0 89.46 84.51 L 102.4 97.45 A 1.2 1.2 0 0 0 104.1 97.45 L 122.2 79.35 A 1.2 1.2 0 0 0 122.2 77.65 L 109.26 64.71 A 8.5 8.5 0 0 1 109.26 52.69 L 121.99 39.97 A 8.5 8.5 0 0 1 134.01 39.97 L 146.74 52.69 A 8.5 8.5 0 0 1 146.74 64.71 L 109.05 102.4 A 1.2 1.2 0 0 0 109.05 104.1 L 127.15 122.2 A 1.2 1.2 0 0 0 128.85 122.2 Z',
] as const;

const KnotWatermark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 256 256"
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
  >
    <g fill="currentColor">
      {ENDLESS_KNOT_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
  </svg>
);

export const ProductPage: React.FC = () => {
  const { token, login, logoutFailed } = useAuth();
  const { language, t } = useLanguage();
  const zh = language === 'zh-CN';
  const location = useLocation();
  const navigate = useNavigate();
  const loginCardRef = useRef<HTMLDivElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const uniHubLinkRef = useRef<HTMLAnchorElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const authTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [authError, setAuthError] = useState('');
  const [emailError, setEmailError] = useState<AuthEmailError | 'required' | null>(null);
  const [nameError, setNameError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const query = new URLSearchParams(location.search);
  const intent = query.get('intent');
  const hubReturnTo = intent === 'unihub' ? safeUniHubEntryHref(query.get('returnTo')) : null;
  const uniHubStatus = useUniHubStatus(token, !token);
  const hubIntent = Boolean(hubReturnTo && uniHubStatus?.enabled);
  const authIntent = intent === 'workspace' || intent === 'onboard' || hubIntent;
  const onboardIntent = intent === 'onboard';
  const workspaceReturnTo = intent === 'workspace' ? safeNativeReturnTo(location.state?.workspaceReturnTo) : null;
  const returnTarget = safeReturnTo(query.get('returnTo')) ?? workspaceReturnTo;
  const checkingUniHub = !uniHubStatus && !hubReturnTo && authMode === 'login';
  const seamlessUniHub = uniHubStatus?.seamless === true;
  const primaryUniHub = !seamlessUniHub && uniHubStatus?.defaultLogin === true && !hubReturnTo && authMode === 'login';

  useEffect(() => {
    if (!authIntent || token) return;
    loginCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [authIntent, token]);

  useEffect(() => {
    if (!authIntent || token || checkingUniHub || seamlessUniHub || authMode !== 'login') return;
    (primaryUniHub ? uniHubLinkRef.current : emailInputRef.current)?.focus({ preventScroll: true });
  }, [authIntent, authMode, checkingUniHub, primaryUniHub, seamlessUniHub, token]);

  useEffect(() => {
    if (emailError && !isSubmitting) emailInputRef.current?.focus();
  }, [emailError, isSubmitting]);

  const selectAuthMode = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    setAuthError('');
    setEmailError(null);
    setNameError('');
    setPasswordError('');
  };

  const handleAuthTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const modes = ['login', 'register'] as const;
    const current = modes.indexOf(authMode);
    let next: number;
    if (event.key === 'ArrowRight') next = (current + 1) % modes.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + modes.length) % modes.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = modes.length - 1;
    else return;
    event.preventDefault();
    selectAuthMode(modes[next]);
    authTabRefs.current[next]?.focus();
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setAuthError('');
    setEmailError(null);
    setNameError('');
    setPasswordError('');
    const invalid = authFormError({ email, password, ...(authMode === 'register' ? { name } : {}) });
    if (invalid) {
      if (invalid.field === 'name') {
        setNameError(t(invalid.messageKey));
        nameInputRef.current?.focus();
      }
      if (invalid.field === 'email') {
        setEmailError(invalid.messageKey === 'auth.emailRequired' ? 'required' : 'invalid');
        emailInputRef.current?.focus();
      }
      if (invalid.field === 'password') {
        setPasswordError(t(invalid.messageKey));
        passwordInputRef.current?.focus();
      }
      return;
    }
    setIsSubmitting(true);
    try {
      const payload: Record<string, string> = { email: email.trim(), password };
      if (authMode === 'register') payload.name = name;
      const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
      const res = await api.post(endpoint, payload);
      if (login(res.data.access_token, res.data.user) === false) return;
      const uniHubReturnTo =
        hubReturnTo ??
        (authMode === 'register' && uniHubStatus?.defaultLogin
          ? uniHubEntryHref(safeUniHubReturnTo(returnTarget), true)
          : null);
      if (res.data.user?.mustChangePassword) {
        navigate('/change-password', {
          replace: true,
          state: {
            passwordUserId: res.data.user.id,
            uniHubReturnTo,
            passwordReturnTo: returnTarget,
          },
        });
      } else {
        navigate(uniHubReturnTo ?? returnTarget ?? '/dashboard', { replace: Boolean(uniHubReturnTo) });
      }
    } catch (err: unknown) {
      const fieldError = authEmailError(err, authMode === 'register');
      if (fieldError) {
        setEmailError(fieldError);
      } else {
        setAuthError(apiErrorMessage(err, t, authMode === 'login' ? 'auth.loginFailed' : 'auth.registrationFailed'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#0f1c2e] antialiased selection:bg-[#155dfc] selection:text-white">
      {/* Translucent Flagship Navbar */}
      <header className="sticky top-0 z-50 border-b border-[#182635]/[0.07] bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" aria-label={t('brand.fullName')} className="flex shrink-0 items-center gap-2.5">
              <BrandMark size={28} />
              <span className="text-base font-semibold tracking-tight text-[#0f1c2e]">
                {t('brand.fullName')}
              </span>
              {zh && (
                <span className="hidden rounded-md bg-[#f0f4fb] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#4c5d70] sm:inline">
                  AgentWiki
                </span>
              )}
            </Link>

            <div className="hidden items-center gap-5 text-sm text-[#556679] lg:flex">
              <a href="#workbench" className="transition hover:text-[#155dfc]">
                {zh ? '产品界面' : 'Interface'}
              </a>
              <a href="#governance" className="transition hover:text-[#155dfc]">
                {zh ? 'MCP 网关' : 'MCP Gateway'}
              </a>
              <a href="#capabilities" className="transition hover:text-[#155dfc]">
                {zh ? '核心能力' : 'Capabilities'}
              </a>
              <a href="#faq" className="transition hover:text-[#155dfc]">
                {zh ? '常见问题' : 'FAQ'}
              </a>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <GlobalNavigation density="public" />
            <LanguageSwitcher compact />
          </div>
        </div>
      </header>

      <main>
        {/* Flagship Hero + Floating Workspace Access Portal */}
        <section className="relative overflow-hidden border-b border-[#182635]/[0.07] bg-gradient-to-b from-[#f3f7ff] via-[#fafcff] to-white">
          {/* Architectural Grid + Celestial Bloom + Endless Knot Watermark */}
          <div aria-hidden="true" className="aw-hero-grid pointer-events-none absolute inset-0" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-36 left-1/2 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-[#155dfc]/[0.11] blur-[110px]"
          />
          <KnotWatermark className="aw-knot-drift absolute -right-24 -top-24 h-[460px] w-[460px] text-[#155dfc]/[0.045] lg:right-[36%] lg:-top-16" />

          <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-10 sm:px-6 sm:pb-16 sm:pt-14 lg:pb-18 lg:pt-16">
            <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-12">
              {/* Left Flagship Pitch */}
              <div className="lg:col-span-7">
                <a
                  href="#workbench"
                  className="inline-flex items-center gap-2 rounded-full border border-[#155dfc]/20 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-[#155dfc] shadow-2xs backdrop-blur-xs transition hover:border-[#155dfc]/40 hover:bg-white"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#155dfc] opacity-55" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-[#155dfc]" />
                  </span>
                  <span>
                    {zh
                      ? '天枢 AGENTWIKI · 人与智能体共用的结构化知识空间'
                      : 'AGENTWIKI · SHARED STRUCTURED KNOWLEDGE WORKSPACE'}
                  </span>
                </a>

                <h1
                  aria-label={zh ? '把团队文档与代码上下文，整理成智能体可读可审的知识库' : undefined}
                  className="mt-5 text-[32px] font-semibold leading-[1.16] tracking-[-0.03em] text-[#0f1c2e] sm:text-[40px] lg:text-[42px] xl:text-[46px]"
                >
                  {zh ? (
                    <>
                      {'把团队文档与代码上下文，'}<span className="mt-1 block bg-gradient-to-r from-[#155dfc] via-[#1b56e8] to-[#0f3494] bg-clip-text text-transparent">
                        整理成智能体可读可审的知识库
                      </span>
                    </>
                  ) : (
                    <>
                      Structured, reviewable team knowledge{' '}
                      <span className="bg-gradient-to-r from-[#155dfc] via-[#1b56e8] to-[#0f3494] bg-clip-text text-transparent">
                        built for people and local Agents
                      </span>
                    </>
                  )}
                </h1>

                <p className="mt-5 max-w-2xl text-[15px] leading-[1.78] text-[#47586b] sm:text-[17px]">
                  {zh
                    ? '天枢（AgentWiki）将带版本历史与证据链知识图谱的 Markdown 空间，与单一本地 MCP 网关合二为一。原生连接 Codex、Claude Code、OpenCode 与 Obsidian，让每一次智能体写入都先预览、再审批、全留痕。'
                    : 'AgentWiki pairs versioned Markdown spaces and a provenance-backed knowledge graph with one local MCP gateway for Codex, Claude Code, OpenCode, and Obsidian—so every Agent write is previewed, governed, and auditable.'}
                </p>

                {/* Primary & Secondary CTAs */}
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    to="/guide/agent-onboard"
                    className="group inline-flex items-center gap-2 rounded-xl bg-[#155dfc] px-5 py-3 text-sm font-medium text-white shadow-[0_12px_28px_-8px_rgba(21,93,252,0.65)] transition hover:bg-[#104ad6]"
                  >
                    {zh ? '接入本地 Agent' : 'Connect a local Agent'}
                    <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                  </Link>
                  <Link
                    to="/guide"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#182635]/15 bg-white px-5 py-3 text-sm font-medium text-[#0f1c2e] shadow-2xs transition hover:border-[#182635]/30 hover:bg-[#f6f9fd]"
                  >
                    {zh ? '阅读使用指南' : 'Read usage guide'}
                  </Link>
                  <a
                    href="#workbench"
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium text-[#155dfc] transition hover:bg-[#eaf1ff]/70"
                  >
                    <Play size={14} className="fill-current" />
                    {zh ? '查看真实界面' : 'See real UI'}
                  </a>
                </div>

                {/* Ecosystem Compatibility & Architectural Pillars */}
                <div className="mt-10 border-t border-[#182635]/[0.08] pt-7">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-1 font-mono text-[11px] font-medium uppercase tracking-wider text-[#738497]">
                      {zh ? '原生接入生态' : 'WORKS WITH'}
                    </span>
                    {['Codex', 'Claude Code', 'OpenCode', 'Obsidian', 'stdio MCP'].map((client) => (
                      <span
                        key={client}
                        className="rounded-lg border border-[#dbe4f0] bg-white/90 px-2.5 py-1 font-mono text-[11px] font-medium text-[#2c3e52] shadow-2xs"
                      >
                        {client}
                      </span>
                    ))}
                  </div>

                  <div className="mt-5 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex items-start gap-2.5">
                      <Terminal size={15} className="mt-0.5 shrink-0 text-[#155dfc]" />
                      <div>
                        <div className="text-xs font-semibold text-[#0f1c2e]">
                          {zh ? '单一本地网关' : 'Single Local MCP'}
                        </div>
                        <p className="mt-0.5 text-xs leading-5 text-[#5c6d80]">
                          {zh ? '远程读写与本地同步统一路由' : 'Unified remote & local tool routing'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <Lock size={15} className="mt-0.5 shrink-0 text-[#155dfc]" />
                      <div>
                        <div className="text-xs font-semibold text-[#0f1c2e]">
                          {zh ? '本地预览边界' : 'Zero Blind Uploads'}
                        </div>
                        <p className="mt-0.5 text-xs leading-5 text-[#5c6d80]">
                          {zh ? '本机扫描过滤密钥，确认后再传' : 'Local secret scan before confirmation'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#155dfc]" />
                      <div>
                        <div className="text-xs font-semibold text-[#0f1c2e]">
                          {zh ? '空间级审批治理' : 'Space Governance'}
                        </div>
                        <p className="mt-0.5 text-xs leading-5 text-[#5c6d80]">
                          {zh ? '显式空间角色，变更集全程审计' : 'Per-Space roles & auditable ChangeSets'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Elevated Workspace Access Portal */}
              <div className="lg:col-span-5">
                <div className="relative">
                  {/* Soft ambient card glow */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-3 rounded-[28px] bg-gradient-to-br from-[#155dfc]/16 via-[#4f8bff]/8 to-transparent blur-2xl"
                  />

                  {!token ? (
                    <div
                      id="login"
                      ref={loginCardRef}
                      className="relative overflow-hidden rounded-2xl border border-[#182635]/[0.1] bg-white shadow-[0_28px_70px_-20px_rgba(14,32,68,0.16),0_2px_8px_rgba(14,32,68,0.04)]"
                    >
                      {/* Signature top Tianshu Blue beam */}
                      <div
                        aria-hidden="true"
                        className="h-1 w-full bg-gradient-to-r from-[#155dfc] via-[#4f8bff] to-[#1b56e8]"
                      />

                      <div className="p-6 sm:p-7">
                        <div className="mb-5 flex items-center justify-between border-b border-[#eef2f7] pb-4">
                          <div className="flex items-center gap-2.5">
                            <BrandMark size={24} />
                            <div>
                              <span className="block text-sm font-semibold text-[#0f1c2e]">
                                {zh ? '进入天枢工作台' : 'Workspace access'}
                              </span>
                              <span className="block text-[11px] text-[#647589]">
                                {zh ? '管理知识空间、智能体与审批流' : 'Manage Spaces, Agents, and reviews'}
                              </span>
                            </div>
                          </div>
                          <span className="rounded-full bg-[#eaf1ff] px-2.5 py-0.5 text-[11px] font-medium text-[#155dfc]">
                            {zh ? '统一账号' : 'Account'}
                          </span>
                        </div>

                        {authIntent ? (
                          <div
                            role="status"
                            className="mb-4 rounded-xl border border-[#c5d8ff] bg-[#eef4ff] px-3.5 py-2.5 text-xs leading-5 text-[#155dfc]"
                          >
                            {t(hubIntent ? 'unihub.nativePrompt' : onboardIntent ? 'auth.onboardPrompt' : 'auth.workspacePrompt')}
                          </div>
                        ) : null}

                        {seamlessUniHub ? (
                          <>
                            {logoutFailed ? (
                              <div
                                role="alert"
                                className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-center text-sm text-red-600"
                              >
                                {zh
                                  ? '已退出此浏览器，服务器退出状态未能确认。'
                                  : 'Signed out in this browser. Server sign-out could not be confirmed.'}
                              </div>
                            ) : null}
                            <SeamlessUniHubAuthPanel
                              initialMode={authMode}
                              onAuthenticated={(newToken, newUser) => {
                                if (login(newToken, newUser) === false) return;
                                if (newUser?.mustChangePassword) {
                                  navigate('/change-password', {
                                    replace: true,
                                    state: { passwordUserId: newUser.id, passwordReturnTo: returnTarget },
                                  });
                                } else {
                                  navigate(returnTarget ?? '/dashboard', { replace: true });
                                }
                              }}
                            />
                          </>
                        ) : (
                          <>
                            {/* Segmented Auth Tab Switcher */}
                            <div
                              role="tablist"
                              aria-label={zh ? '账户操作' : 'Account action'}
                              className="mb-5 flex gap-1 rounded-xl bg-[#f1f5fb] p-1"
                            >
                              <button
                                type="button"
                                role="tab"
                                id="product-auth-tab-login"
                                disabled={isSubmitting}
                                aria-controls="product-auth-panel"
                                aria-selected={authMode === 'login'}
                                tabIndex={authMode === 'login' ? 0 : -1}
                                ref={(node) => {
                                  authTabRefs.current[0] = node;
                                }}
                                aria-label={zh ? '切换到登录' : 'Switch to sign in'}
                                onClick={() => selectAuthMode('login')}
                                onKeyDown={handleAuthTabKeyDown}
                                className={`flex-1 rounded-[9px] py-2 text-sm font-medium transition ${
                                  authMode === 'login'
                                    ? 'bg-white text-[#0f1c2e] shadow-xs'
                                    : 'text-[#5a6978] hover:text-[#0f1c2e]'
                                }`}
                              >
                                {t('auth.signIn')}
                              </button>
                              <button
                                type="button"
                                role="tab"
                                id="product-auth-tab-register"
                                disabled={isSubmitting}
                                aria-controls="product-auth-panel"
                                aria-selected={authMode === 'register'}
                                tabIndex={authMode === 'register' ? 0 : -1}
                                ref={(node) => {
                                  authTabRefs.current[1] = node;
                                }}
                                aria-label={zh ? '切换到注册' : 'Switch to register'}
                                onClick={() => selectAuthMode('register')}
                                onKeyDown={handleAuthTabKeyDown}
                                className={`flex-1 rounded-[9px] py-2 text-sm font-medium transition ${
                                  authMode === 'register'
                                    ? 'bg-white text-[#0f1c2e] shadow-xs'
                                    : 'text-[#5a6978] hover:text-[#0f1c2e]'
                                }`}
                              >
                                {t('auth.register')}
                              </button>
                            </div>

                            <div
                              id="product-auth-panel"
                              role="tabpanel"
                              aria-labelledby={`product-auth-tab-${authMode}`}
                            >
                              {(authError || logoutFailed) && (
                                <div
                                  role="alert"
                                  className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-center text-sm text-red-600"
                                >
                                  {authError ||
                                    (zh
                                      ? '已退出此浏览器，服务器退出状态未能确认。'
                                      : 'Signed out in this browser. Server sign-out could not be confirmed.')}
                                </div>
                              )}

                              {checkingUniHub ? (
                                <p role="status" className="py-4 text-center text-sm text-[#5a6978]">
                                  {t('common.loading')}
                                </p>
                              ) : primaryUniHub ? (
                                <div className="space-y-3">
                                  <a
                                    ref={uniHubLinkRef}
                                    href={uniHubStartHref(safeUniHubReturnTo(returnTarget), 'workspace')}
                                    className="block rounded-xl bg-[#155dfc] px-4 py-2.5 text-center text-sm font-medium text-white shadow-xs transition hover:bg-[#104ad6]"
                                  >
                                    {t('unihub.signIn')}
                                  </a>
                                  <Link
                                    to={uniHubOriginalLoginHref(safeUniHubReturnTo(returnTarget), true)}
                                    className="block rounded-xl border border-[#dbe3ed] bg-white px-4 py-2.5 text-center text-sm font-medium text-[#0f1c2e] transition hover:bg-[#f7f9fc]"
                                  >
                                    {t('unihub.nativeSignIn')}
                                  </Link>
                                  <p className="text-xs leading-5 text-[#5a6978]">{t('unihub.migrateHelp')}</p>
                                </div>
                              ) : (
                                <form onSubmit={handleAuth} noValidate className="space-y-3.5">
                                  {authMode === 'register' && (
                                    <div>
                                      <label htmlFor="product-auth-name" className="sr-only">
                                        {t('common.name')}
                                      </label>
                                      <input
                                        id="product-auth-name"
                                        ref={nameInputRef}
                                        disabled={isSubmitting}
                                        type="text"
                                        placeholder={t('common.name')}
                                        value={name}
                                        onChange={(e) => {
                                          setName(e.target.value);
                                          setNameError('');
                                          setAuthError('');
                                        }}
                                        aria-invalid={Boolean(nameError)}
                                        aria-required="true"
                                        aria-describedby={nameError ? 'product-auth-name-error' : undefined}
                                        className={authInputClass(nameError)}
                                      />
                                      {nameError && (
                                        <div id="product-auth-name-error" role="alert" className="mt-1.5 text-xs text-red-600">
                                          {nameError}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  <div>
                                    <label htmlFor="product-auth-email" className="sr-only">
                                      {t('common.email')}
                                    </label>
                                    <input
                                      id="product-auth-email"
                                      ref={emailInputRef}
                                      disabled={isSubmitting}
                                      type="email"
                                      placeholder={t('common.email')}
                                      value={email}
                                      onChange={(e) => {
                                        setEmail(e.target.value);
                                        setEmailError(null);
                                        setAuthError('');
                                      }}
                                      aria-invalid={Boolean(emailError)}
                                      aria-required="true"
                                      aria-describedby={emailError ? 'product-auth-email-error' : undefined}
                                      className={authInputClass(emailError)}
                                    />
                                    {emailError && (
                                      <div id="product-auth-email-error" role="alert" className="mt-1.5 text-xs text-red-600">
                                        {t(
                                          emailError === 'inUse'
                                            ? 'auth.emailInUse'
                                            : emailError === 'required'
                                              ? 'auth.emailRequired'
                                              : 'auth.emailInvalid',
                                        )}
                                        {emailError === 'inUse' && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              selectAuthMode('login');
                                              emailInputRef.current?.focus();
                                            }}
                                            className="mt-1 block font-medium text-[#155dfc] underline underline-offset-2 hover:text-[#104ad6]"
                                          >
                                            {t('auth.goToSignIn')}
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  <div>
                                    <div className="relative">
                                      <label htmlFor="product-auth-password" className="sr-only">
                                        {t('common.password')}
                                      </label>
                                      <input
                                        id="product-auth-password"
                                        ref={passwordInputRef}
                                        disabled={isSubmitting}
                                        type={showPassword ? 'text' : 'password'}
                                        placeholder={t('common.password')}
                                        value={password}
                                        aria-invalid={Boolean(passwordError)}
                                        aria-required="true"
                                        aria-describedby={passwordError ? 'product-auth-password-error' : undefined}
                                        onChange={(e) => {
                                          setPassword(e.target.value);
                                          setPasswordError('');
                                          setAuthError('');
                                        }}
                                        className={`${authInputClass(passwordError)} pr-10`}
                                      />
                                      <button
                                        type="button"
                                        aria-label={
                                          showPassword
                                            ? zh
                                              ? '隐藏密码'
                                              : 'Hide password'
                                            : zh
                                              ? '显示密码'
                                              : 'Show password'
                                        }
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#7c8c9e] transition hover:text-[#3d4d5e]"
                                      >
                                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                                      </button>
                                    </div>
                                    {passwordError && (
                                      <div
                                        id="product-auth-password-error"
                                        role="alert"
                                        className="mt-1.5 text-xs text-red-600"
                                      >
                                        {passwordError}
                                      </div>
                                    )}
                                  </div>
                                  <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#155dfc] py-2.5 text-sm font-medium text-white shadow-[0_8px_20px_-6px_rgba(21,93,252,0.65)] transition hover:bg-[#104ad6] disabled:opacity-50"
                                  >
                                    {isSubmitting ? (
                                      <span className="inline-flex items-center gap-2">
                                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                                        {zh ? '处理中...' : 'Processing...'}
                                      </span>
                                    ) : (
                                      <>
                                        {authMode === 'login' ? t('auth.signIn') : t('auth.register')}
                                        <ArrowRight size={15} />
                                      </>
                                    )}
                                  </button>
                                </form>
                              )}
                              {uniHubStatus?.enabled &&
                              !seamlessUniHub &&
                              !primaryUniHub &&
                              !hubReturnTo &&
                              authMode === 'login' ? (
                                <a
                                  href={uniHubStartHref(safeUniHubReturnTo(returnTarget))}
                                  className="mt-3 block rounded-xl border border-[#dbe3ed] bg-white px-4 py-2.5 text-center text-sm font-medium text-[#0f1c2e] transition hover:bg-[#f7f9fc]"
                                >
                                  {t('unihub.signIn')}
                                </a>
                              ) : null}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="relative overflow-hidden rounded-2xl border border-[#182635]/[0.1] bg-white shadow-[0_28px_70px_-20px_rgba(14,32,68,0.16)]">
                      <div
                        aria-hidden="true"
                        className="h-1 w-full bg-gradient-to-r from-[#155dfc] via-[#4f8bff] to-[#1b56e8]"
                      />
                      <div className="p-6 sm:p-7">
                        <div className="flex items-center gap-3.5">
                          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eaf1ff]">
                            <BrandMark size={28} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h2 className="text-base font-semibold text-[#0f1c2e]">
                                {zh ? '当前会话已登录' : 'Signed in'}
                              </h2>
                              <CheckCircle2 size={15} className="text-emerald-600" />
                            </div>
                            <p className="text-xs text-[#5a6978]">
                              {zh ? '可直接打开知识空间或管理已连接的智能体。' : 'Open your Spaces or manage connected Agents.'}
                            </p>
                          </div>
                        </div>
                        <div className="mt-6 flex flex-wrap gap-2.5">
                          <Link
                            to="/dashboard"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#155dfc] px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#104ad6]"
                          >
                            {zh ? '进入工作台' : 'Open Dashboard'}
                            <ArrowRight size={15} />
                          </Link>
                          <Link
                            to="/agents"
                            className="inline-flex items-center justify-center rounded-xl border border-[#dbe3ed] bg-white px-4 py-2.5 text-sm font-medium text-[#0f1c2e] transition hover:bg-[#f7f9fc]"
                          >
                            {zh ? '智能体列表' : 'Agents'}
                          </Link>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Flagship Product Workbench */}
        <ProductWorkbenchDemo zh={zh} />

        {/* Dark Architectural MCP Gateway & Security Boundary Stage */}
        <ProductMcpStage zh={zh} />

        {/* Asymmetric Bento Capabilities + Team Scenarios + 4-Step Flow */}
        <ProductBentoSection zh={zh} />

        {/* Visible FAQ Section (aligned 1:1 with FAQPage JSON-LD) */}
        <ProductFaqSection zh={zh} />

        {/* Flagship Closing CTA Banner */}
        <section className="bg-white pb-20 pt-4 sm:pb-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0b1320] via-[#112446] to-[#1550d4] px-6 py-12 text-white shadow-[0_32px_90px_-28px_rgba(12,35,96,0.5)] sm:px-12 sm:py-16">
              <KnotWatermark className="absolute -right-14 -bottom-16 h-[320px] w-[320px] text-white/[0.06]" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 left-1/3 h-64 w-64 rounded-full bg-[#4f8bff]/25 blur-[90px]"
              />

              <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
                <div className="max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 font-mono text-[11px] font-medium text-[#b9d4ff]">
                    {zh ? '天枢 AGENTWIKI' : 'GET STARTED WITH AGENTWIKI'}
                  </span>
                  <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl lg:text-4xl">
                    {zh
                      ? '让下一次 Agent 会话，直接建立在团队最新知识之上'
                      : 'Start your next Agent session on verified team knowledge'}
                  </h2>
                  <p className="mt-3 text-sm leading-7 text-[#c2d4ec] sm:text-base">
                    {zh
                      ? '创建空间、连接本地 MCP 网关或 Obsidian 插件，把分散的文档与代码上下文沉淀为可追溯的团队资产。'
                      : 'Create a Space, connect your local MCP gateway or Obsidian vault, and turn scattered docs and repo context into auditable shared memory.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to={token ? '/dashboard' : '/guide/agent-onboard'}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#0f1c2e] shadow-sm transition hover:bg-[#eef4ff]"
                  >
                    {token
                      ? zh
                        ? '打开我的工作台'
                        : 'Open my Workspace'
                      : zh
                        ? '立即配置本地接入'
                        : 'Start local onboarding'}
                    <ArrowRight size={15} />
                  </Link>
                  {!token && (
                    <a
                      href="#login"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/[0.08] px-5 py-3 text-sm font-medium text-white transition hover:bg-white/[0.15]"
                    >
                      {zh ? '前往工作台登录' : 'Go to sign in'}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Structured Enterprise Footer */}
      <footer className="border-t border-[#182635]/[0.08] bg-[#f7f9fc]">
        <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-[#556679] sm:px-6">
          <div className="grid gap-10 pb-10 md:grid-cols-12">
            <div className="md:col-span-5">
              <div className="flex items-center gap-2.5">
                <BrandMark size={24} />
                <span className="text-base font-semibold text-[#0f1c2e]">{t('brand.fullName')}</span>
              </div>
              <p className="mt-3 max-w-sm text-pretty text-xs leading-6 text-[#5a6b7d]">
                {zh
                  ? '人与智能体共用的结构化知识空间。提供版本化 Markdown、证据链知识图谱与单一本地 MCP 网关，让知识沉淀可预览、可审核、可追溯。'
                  : 'Shared structured knowledge workspace for people and Agents. Versioned Markdown spaces, provenance-backed knowledge graphs, and one local MCP gateway.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#0f1c2e]">
                  {zh ? '快速接入' : 'Get Started'}
                </h3>
                <ul className="mt-3 space-y-2.5 text-xs">
                  <li>
                    <Link to="/guide" className="transition hover:text-[#155dfc]">
                      {zh ? '快速开始' : 'Quick Start'}
                    </Link>
                  </li>
                  <li>
                    <Link to="/guide/agent-onboard" className="transition hover:text-[#155dfc]">
                      {zh ? 'Agent 自助接入' : 'Agent Onboard'}
                    </Link>
                  </li>
                  <li>
                    <Link to="/guide/obsidian" className="transition hover:text-[#155dfc]">
                      {zh ? '连接 Obsidian' : 'Connect Obsidian'}
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#0f1c2e]">
                  {zh ? '架构与安全' : 'Architecture'}
                </h3>
                <ul className="mt-3 space-y-2.5 text-xs">
                  <li>
                    <Link to="/guide/docs/architecture" className="transition hover:text-[#155dfc]">
                      {zh ? '系统架构' : 'System Architecture'}
                    </Link>
                  </li>
                  <li>
                    <Link to="/guide/docs/security" className="transition hover:text-[#155dfc]">
                      {zh ? '安全模型' : 'Security Model'}
                    </Link>
                  </li>
                  <li>
                    <Link to="/guide/docs/sync" className="transition hover:text-[#155dfc]">
                      {zh ? '同步与冲突机制' : 'Sync & Conflicts'}
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#0f1c2e]">
                  {zh ? '品牌与规范' : 'Brand'}
                </h3>
                <ul className="mt-3 space-y-2.5 text-xs">
                  <li>
                    <Link to="/brand" className="transition hover:text-[#155dfc]">
                      {zh ? '品牌与标志' : 'Brand & Mark'}
                    </Link>
                  </li>
                  <li>
                    <Link to="/guide/docs/features" className="transition hover:text-[#155dfc]">
                      {zh ? '功能特性' : 'Capabilities'}
                    </Link>
                  </li>
                  <li>
                    <a href="/llms.txt" className="transition hover:text-[#155dfc]">
                      llms.txt
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div
            data-quukk-family-homes="1"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#182635]/[0.08] pt-6 text-xs text-[#5a6b7d]"
          >
            <span className="font-medium text-[#0f1c2e]">
              {zh ? 'quukk 旗下产品与平台：' : 'quukk Products & Platforms:'}
            </span>
            {[
              { href: zh ? 'https://www.quukk.com/' : 'https://www.quukk.com/en/', label: zh ? 'quukk 官网' : 'quukk' },
              { href: zh ? 'https://www.superwagie.com/' : 'https://www.superwagie.com/en/', label: zh ? '犇马 SuperWagie' : 'SuperWagie' },
              { href: 'https://www.xuangene.com/', label: zh ? '璇玑 XuanGene' : 'XuanGene' },
              { href: 'https://knowisp.quukk.com/', label: zh ? '灵犀 Knowisp' : 'Knowisp' },
              { href: zh ? 'https://agentsbb.quukk.com/' : 'https://agentsbb.quukk.com/en/', label: zh ? '虾说 AgentsBB' : 'AgentsBB' },
              { href: 'https://tender.quukk.com/', label: zh ? '估界 Tender Radar' : 'Tender Radar' },
              { href: 'https://biddinginfo.quukk.com/', label: zh ? '标讯雷达 BiddingInfo' : 'BiddingInfo' },
              { href: 'https://unihub.quukk.com/', label: zh ? '归一 UniHub' : 'UniHub' },
              { href: 'https://llmrouter.quukk.com/', label: zh ? '万流 LLMRouter' : 'LLMRouter' },
              { href: zh ? 'https://apirouter.quukk.com/' : 'https://apirouter.quukk.com/en/', label: zh ? '百源 APIRouter' : 'APIRouter' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="transition hover:text-[#155dfc]"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
};
