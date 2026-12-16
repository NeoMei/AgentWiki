import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { safeNativeReturnTo } from '../../App';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { ArrowRight, Check, Eye, EyeOff } from 'lucide-react';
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

const authInputClass = (error: string | null) =>
  `w-full rounded-[10px] border bg-white px-3.5 py-2.5 text-sm text-[#182635] placeholder-[#8796a8] transition focus:outline-none focus:ring-2 ${
    error
      ? 'border-red-500 focus:border-red-500 focus:ring-red-500/15'
      : 'border-[#dbe3ed] focus:border-[#1b56e8] focus:ring-[#1b56e8]/15'
  }`;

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

  const capabilities = [
    {
      index: '01',
      title: zh ? 'Markdown 与版本快照' : 'Markdown & Version Snapshots',
      desc: zh
        ? '支持 CommonMark、GFM、任务清单、[[Wiki 链接]]、KaTeX 公式与 Mermaid 图表。每次保存生成不可变历史版本，可按版本比对与恢复。'
        : 'Supports CommonMark, GFM, task lists, [[wiki links]], KaTeX math, and Mermaid diagrams. Every save creates an immutable snapshot for diffing and rollback.',
    },
    {
      index: '02',
      title: zh ? '带证据链的知识图谱' : 'Provenance Knowledge Graph',
      desc: zh
        ? '记录页面之间的依赖与语义关系，每条关联附带来源页面、原文依据和置信度，并按空间目录结构在画布中分组呈现。'
        : 'Tracks typed references and semantic relations across pages, preserving the source page, supporting excerpt, and confidence score on each edge.',
    },
    {
      index: '03',
      title: zh ? '权限内混合检索' : 'Permission-Scoped Search',
      desc: zh
        ? '结合向量嵌入检索与关键词匹配，支持用自然语言定位跨页面上下文；检索结果严格限定在当前账号或智能体已获授权的空间内。'
        : 'Combines vector retrieval with keyword matching so natural-language questions find relevant pages strictly within granted Spaces.',
    },
    {
      index: '04',
      title: zh ? '单一本地 MCP 网关' : 'Single Local MCP Gateway',
      desc: zh
        ? 'Codex、Claude Code、OpenCode 等客户端只需配置一个 agentwiki stdio 网关，在本地统一路由远程读写、本地扫描与同步工作流。'
        : 'Clients like Codex, Claude Code, and OpenCode register one agentwiki stdio gateway that routes remote wiki operations and local sync tools.',
    },
    {
      index: '05',
      title: zh ? '本地目录与 Obsidian 同步' : 'Local Repo & Obsidian Sync',
      desc: zh
        ? '代码仓库与本地文档先在本地完成扫描和增删改预览，经当前对话确认后再同步；Obsidian 笔记可通过插件按空间映射本地目录。'
        : 'Repositories and local folders are scanned and previewed locally before confirmed upload; Obsidian vaults map directly to Spaces via plugin.',
    },
    {
      index: '06',
      title: zh ? '空间角色与变更集审核' : 'Space Roles & Review Flow',
      desc: zh
        ? '智能体不自动继承用户权限，按空间显式授予 Reader、Editor 或 Publisher。支持“无需审核”直发或“始终审核”人工审批，全程记录活动日志。'
        : 'Agents receive explicit per-Space Reader, Editor, or Publisher grants, governed by No review or Always review ChangeSets and full audit logs.',
    },
  ] as const;

  const workflow = [
    {
      num: '01',
      title: zh ? '建立空间与审核策略' : 'Create a Space & policy',
      desc: zh
        ? '按项目或团队划分独立空间，设置“无需审核”自动发布或“始终审核”人工确认。'
        : 'Organize pages by project or team and set No review or Always review per Space.',
    },
    {
      num: '02',
      title: zh ? '连接本地 Agent 或 Obsidian' : 'Connect local tools',
      desc: zh
        ? '粘贴一段自助接入提示词给本地 Agent，或在 Obsidian 插件中完成浏览器授权。'
        : 'Paste one onboarding prompt into your local Agent or approve the Obsidian plugin in your browser.',
    },
    {
      num: '03',
      title: zh ? '本地预览后再同步' : 'Preview locally before sync',
      desc: zh
        ? '先在本地检查新增、更新、删除清单与模型边界，明确同意后再向服务端提交。'
        : 'Inspect added, updated, and deleted items locally; upload starts only after explicit confirmation.',
    },
    {
      num: '04',
      title: zh ? '审阅变更与追溯上下文' : 'Review diffs & trace provenance',
      desc: zh
        ? '每次写入留存变更集、版本历史与 MCP 调用记录，人类成员随时审阅、对比或回退。'
        : 'Every write records a ChangeSet, version snapshot, and MCP call log for human inspection or rollback.',
    },
  ] as const;

  return (
    <div className="min-h-screen bg-[#f7f9fc] text-[#182635]">
      {/* Top Navbar */}
      <nav className="sticky top-0 z-50 border-b border-[#dbe3ed] bg-white/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link to="/" aria-label={t('brand.fullName')} className="flex shrink-0 items-center gap-2">
            <BrandMark size={28} />
            <span className="text-base font-semibold tracking-tight text-[#182635]">
              {t('brand.fullName')}
            </span>
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            <GlobalNavigation density="public" />
            <LanguageSwitcher compact />
          </div>
        </div>
      </nav>

      {/* Hero + Workspace Sign-In */}
      <section className="border-b border-[#dbe3ed]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-14">
            {/* Left Editorial Pitch */}
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold tracking-wider text-[#1b56e8]">
                {zh ? '天枢 AGENTWIKI · 人与智能体共用的知识空间' : 'AGENTWIKI · SHARED KNOWLEDGE WORKSPACE'}
              </p>
              <h1 className="mt-3.5 text-3xl font-semibold leading-[1.16] tracking-tight text-[#182635] sm:text-4xl lg:text-[44px]">
                {zh
                  ? '把团队文档与代码上下文，整理成智能体可读可审的知识库'
                  : 'Structured, reviewable team knowledge built for people and local Agents'}
              </h1>
              <p className="mt-5 max-w-2xl text-[15px] leading-7 text-[#4a5a6b] sm:text-base">
                {zh
                  ? '天枢（AgentWiki）在网页端提供带版本历史与知识图谱的 Markdown 空间，并通过单一本地 MCP 网关连接 Codex、Claude Code、OpenCode 与 Obsidian。每次智能体写入都按空间角色与审核策略留存完整记录。'
                  : 'AgentWiki combines versioned Markdown spaces and a provenance-backed knowledge graph on the web with one local MCP gateway for Codex, Claude Code, OpenCode, and Obsidian. Every Agent write follows Space roles and review policy.'}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/guide/agent-onboard"
                  className="inline-flex items-center gap-2 rounded-[10px] bg-[#1b56e8] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#1445c4]"
                >
                  {zh ? '接入本地 Agent' : 'Connect a local Agent'}
                  <ArrowRight size={15} />
                </Link>
                <Link
                  to="/guide"
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#dbe3ed] bg-white px-4 py-2.5 text-sm font-medium text-[#182635] transition hover:border-[#b8c7da] hover:bg-[#f2f6fb]"
                >
                  {zh ? '阅读使用指南' : 'Read usage guide'}
                </Link>
                <Link
                  to="/guide/obsidian"
                  className="px-1.5 py-2 text-sm font-medium text-[#174cd6] underline underline-offset-4 transition hover:text-[#123ba8]"
                >
                  {zh ? 'Obsidian 插件同步' : 'Obsidian sync'}
                </Link>
              </div>

              {/* Architectural Fact Strip */}
              <dl className="mt-10 grid max-w-2xl grid-cols-1 gap-4 border-t border-[#dbe3ed] pt-6 sm:grid-cols-3 sm:gap-6">
                <div>
                  <dt className="text-xs font-semibold text-[#1b56e8]">
                    {zh ? '单一网关' : 'Single MCP'}
                  </dt>
                  <dd className="mt-1 text-xs leading-5 text-[#5a6978]">
                    {zh
                      ? '一套 stdio MCP 工具覆盖远程读写与本地目录同步'
                      : 'One stdio MCP gateway for remote and local tools'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#1b56e8]">
                    {zh ? '本地边界' : 'Local Preview'}
                  </dt>
                  <dd className="mt-1 text-xs leading-5 text-[#5a6978]">
                    {zh
                      ? '目录扫描与差异预览均在本机完成，确认后才上传'
                      : 'Local scan and diff preview before confirmed upload'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#1b56e8]">
                    {zh ? '写入治理' : 'Space Governance'}
                  </dt>
                  <dd className="mt-1 text-xs leading-5 text-[#5a6978]">
                    {zh
                      ? '按空间独立授予角色，人类保留审批与成员管理权'
                      : 'Per-Space Agent roles; humans retain approval control'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right Auth Stage (Cool Mist Stage cradling crisp white panel) */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-[#dbe3ed] bg-[#ecf1f7] p-3 sm:p-4">
                {!token ? (
                  <div
                    id="login"
                    ref={loginCardRef}
                    className="rounded-xl border border-[#dbe3ed] bg-white p-6 sm:p-7"
                  >
                    <div className="mb-4 flex items-center justify-between border-b border-[#edf1f7] pb-3">
                      <span className="text-xs font-semibold text-[#182635]">
                        {zh ? '进入天枢工作台' : 'Workspace access'}
                      </span>
                      <span className="rounded-full bg-[#eaf1ff] px-2 py-0.5 text-[11px] font-medium text-[#174cd6]">
                        {zh ? '统一账号' : 'Account'}
                      </span>
                    </div>

                    {authIntent ? (
                      <div
                        role="status"
                        className="mb-4 rounded-[10px] border border-[#c5d8ff] bg-[#eaf1ff] px-3.5 py-2.5 text-xs leading-5 text-[#174cd6]"
                      >
                        {t(hubIntent ? 'unihub.nativePrompt' : onboardIntent ? 'auth.onboardPrompt' : 'auth.workspacePrompt')}
                      </div>
                    ) : null}

                    {seamlessUniHub ? (
                      <>
                        {logoutFailed ? (
                          <div
                            role="alert"
                            className="mb-4 rounded-[10px] border border-red-200 bg-red-50 p-3 text-center text-sm text-red-600"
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
                        {/* Tab Switcher */}
                        <div
                          role="tablist"
                          aria-label={zh ? '账户操作' : 'Account action'}
                          className="mb-5 flex gap-1 rounded-[10px] bg-[#edf2f8] p-1"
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
                            className={`flex-1 rounded-[8px] py-1.5 text-sm font-medium transition ${
                              authMode === 'login'
                                ? 'bg-white text-[#182635] shadow-xs'
                                : 'text-[#5a6978] hover:text-[#182635]'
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
                            className={`flex-1 rounded-[8px] py-1.5 text-sm font-medium transition ${
                              authMode === 'register'
                                ? 'bg-white text-[#182635] shadow-xs'
                                : 'text-[#5a6978] hover:text-[#182635]'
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
                              className="mb-4 rounded-[10px] border border-red-200 bg-red-50 p-3 text-center text-sm text-red-600"
                            >
                              {authError ||
                                (zh
                                  ? '已退出此浏览器，服务器退出状态未能确认。'
                                  : 'Signed out in this browser. Server sign-out could not be confirmed.')}
                            </div>
                          )}

                          {checkingUniHub ? (
                            <p role="status" className="py-3 text-center text-sm text-[#5a6978]">
                              {t('common.loading')}
                            </p>
                          ) : primaryUniHub ? (
                            <div className="space-y-3">
                              <a
                                ref={uniHubLinkRef}
                                href={uniHubStartHref(safeUniHubReturnTo(returnTarget), 'workspace')}
                                className="block rounded-[10px] bg-[#1b56e8] px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-[#1445c4]"
                              >
                                {t('unihub.signIn')}
                              </a>
                              <Link
                                to={uniHubOriginalLoginHref(safeUniHubReturnTo(returnTarget), true)}
                                className="block rounded-[10px] border border-[#dbe3ed] bg-white px-4 py-2.5 text-center text-sm font-medium text-[#182635] hover:bg-[#f7f9fc]"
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
                                        className="mt-1 block font-medium text-[#174cd6] underline underline-offset-2 hover:text-[#123ba8]"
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
                                className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#1b56e8] py-2.5 text-sm font-medium text-white transition hover:bg-[#1445c4] disabled:opacity-50"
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
                              className="mt-3 block rounded-[10px] border border-[#dbe3ed] bg-white px-4 py-2.5 text-center text-sm font-medium text-[#182635] hover:bg-[#f7f9fc]"
                            >
                              {t('unihub.signIn')}
                            </a>
                          ) : null}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#dbe3ed] bg-white p-6 sm:p-7">
                    <div className="flex items-center gap-3">
                      <BrandMark size={36} />
                      <div>
                        <h2 className="text-base font-semibold text-[#182635]">
                          {zh ? '当前会话已登录' : 'Signed in'}
                        </h2>
                        <p className="text-xs text-[#5a6978]">
                          {zh ? '可直接打开知识空间或管理已连接的智能体。' : 'Open your Spaces or manage connected Agents.'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-6 flex flex-wrap gap-2.5">
                      <Link
                        to="/dashboard"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#1b56e8] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1445c4]"
                      >
                        {zh ? '进入工作台' : 'Open Dashboard'}
                        <ArrowRight size={15} />
                      </Link>
                      <Link
                        to="/agents"
                        className="inline-flex items-center justify-center rounded-[10px] border border-[#dbe3ed] bg-white px-4 py-2.5 text-sm font-medium text-[#182635] transition hover:bg-[#f7f9fc]"
                      >
                        {zh ? '智能体列表' : 'Agents'}
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 01: Dual-Interface Architectural Schematic */}
      <section className="border-b border-[#dbe3ed] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? '01 / 双端协同模型' : '01 / DUAL-SURFACE ARCHITECTURE'}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#182635]">
              {zh
                ? '同一套知识空间，同时面向网页阅读与本地智能体调用'
                : 'One authoritative knowledge base for human editors and local MCP Agents'}
            </h2>
            <p className="mt-2.5 text-sm leading-6 text-[#5a6978]">
              {zh
                ? '人类成员在网页端编写文档、浏览关系图谱并管理审核策略；本地 Agent 在本机扫描代码与资料，通过受控变更集读写同一空间。'
                : 'Team members write pages, inspect graph links, and govern review rules on the web, while local Agents scan local repositories and submit auditable ChangeSets.'}
            </p>
          </div>

          <div className="mt-8 rounded-2xl border border-[#dbe3ed] bg-[#ecf1f7] p-3 sm:p-5">
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Web Space Document Specimen */}
              <div className="flex flex-col justify-between rounded-xl border border-[#dbe3ed] bg-white p-5 sm:p-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf1f7] pb-3 text-xs">
                    <div className="flex items-center gap-2 font-mono text-[#5a6978]">
                      <span className="font-medium text-[#182635]">Space: 核心工程文档</span>
                      <span>/</span>
                      <span>gateway-routing.md</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded border border-[#c5d8ff] bg-[#eaf1ff] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#174cd6]">
                        v14
                      </span>
                      <span className="rounded border border-[#dbe3ed] bg-[#f7f9fc] px-1.5 py-0.5 text-[11px] text-[#5a6978]">
                        {zh ? '始终审核' : 'Always review'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 space-y-3">
                    <h3 className="text-base font-semibold text-[#182635]">
                      {zh ? 'MCP 网关分层与空间授权校验' : 'MCP Gateway Routing & Space Grant Verification'}
                    </h3>
                    <p className="text-xs leading-6 text-[#4a5a6b] sm:text-sm">
                      {zh ? (
                        <>
                          连接凭据仅标识 Agent 身份；每次远程调用按{' '}
                          <code className="rounded bg-[#edf2f8] px-1.5 py-0.5 font-mono text-xs text-[#182635]">spaceId</code> 实时核对{' '}
                          <span className="rounded bg-[#eaf1ff] px-1.5 py-0.5 text-xs font-medium text-[#174cd6]">[[空间角色与审核流]]</span>
                          ，未授权空间对智能体不可见。
                        </>
                      ) : (
                        <>
                          Credentials identify only the Agent connection; every remote call checks{' '}
                          <code className="rounded bg-[#edf2f8] px-1.5 py-0.5 font-mono text-xs text-[#182635]">spaceId</code> against{' '}
                          <span className="rounded bg-[#eaf1ff] px-1.5 py-0.5 text-xs font-medium text-[#174cd6]">[[Space Roles & Review]]</span>.
                        </>
                      )}
                    </p>
                    <ul className="space-y-1.5 pt-1 text-xs text-[#4a5a6b]">
                      <li className="flex items-center gap-2">
                        <span className="flex h-4 w-4 items-center justify-center rounded bg-[#1b56e8] text-white">
                          <Check size={10} />
                        </span>
                        <span>
                          {zh
                            ? '本地扫描阶段自动排除含密钥特征的敏感文件'
                            : 'Exclude credential-like files during local directory scan'}
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="flex h-4 w-4 items-center justify-center rounded bg-[#1b56e8] text-white">
                          <Check size={10} />
                        </span>
                        <span>
                          {zh
                            ? '同步前先向服务端权威 Revision 对齐并检测三方冲突'
                            : 'Align with authoritative server Revision before applying updates'}
                        </span>
                      </li>
                    </ul>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1f7] pt-3 font-mono text-[11px] text-[#627284]">
                  <span>
                    {zh
                      ? '图谱关联：derived-from → packages/local-sync (0.94)'
                      : 'Graph edge: derived-from → packages/local-sync (0.94)'}
                  </span>
                  <span className="text-[#174cd6]">{zh ? 'ChangeSet #42 · 人工审批通过' : 'ChangeSet #42 · Approved'}</span>
                </div>
              </div>

              {/* Local MCP Tool Trace Specimen (Light Frost-Slate Code Sheet — harmonious, zero pitch-black glare) */}
              <div className="flex flex-col justify-between rounded-xl border border-[#dbe3ed] bg-[#f7f9fc] p-5 sm:p-6">
                <div>
                  <div className="flex items-center justify-between border-b border-[#dbe3ed] pb-3 font-mono text-xs">
                    <span className="font-semibold text-[#182635]">stdio MCP · agentwiki</span>
                    <span className="rounded bg-[#eaf1ff] px-2 py-0.5 text-[11px] font-medium text-[#174cd6]">
                      {zh ? '本地进程内路由' : 'In-process local router'}
                    </span>
                  </div>

                  <ol className="mt-4 space-y-3">
                    <li className="grid grid-cols-[auto_1fr] gap-3 rounded-lg border border-[#e3eaf3] bg-white px-3.5 py-2.5">
                      <span className="font-mono text-xs font-semibold text-[#1b56e8]">01</span>
                      <div>
                        <code className="font-mono text-xs font-semibold text-[#182635]">local_scan_sources</code>
                        <p className="mt-0.5 text-xs leading-5 text-[#5a6978]">
                          {zh
                            ? '在本机只读检查代码与文档目录，零网络调用，不上传原始代码。'
                            : 'Inspects local directories read-only on your machine with zero network upload.'}
                        </p>
                      </div>
                    </li>
                    <li className="grid grid-cols-[auto_1fr] gap-3 rounded-lg border border-[#e3eaf3] bg-white px-3.5 py-2.5">
                      <span className="font-mono text-xs font-semibold text-[#1b56e8]">02</span>
                      <div>
                        <code className="font-mono text-xs font-semibold text-[#182635]">knowledge_prepare</code>
                        <p className="mt-0.5 text-xs leading-5 text-[#5a6978]">
                          {zh
                            ? '生成绑定哈希的差异预览（新增 / 更新 / 删除 / 字节数），等待当前对话确认。'
                            : 'Builds a hash-bound diff preview (added / updated / deleted / bytes) awaiting approval.'}
                        </p>
                      </div>
                    </li>
                    <li className="grid grid-cols-[auto_1fr] gap-3 rounded-lg border border-[#e3eaf3] bg-white px-3.5 py-2.5">
                      <span className="font-mono text-xs font-semibold text-[#1b56e8]">03</span>
                      <div>
                        <code className="font-mono text-xs font-semibold text-[#182635]">knowledge_confirm_and_sync</code>
                        <p className="mt-0.5 text-xs leading-5 text-[#5a6978]">
                          {zh
                            ? '经用户明确同意后提交变更集，按目标空间策略自动发布或进入待审核。'
                            : 'Uploads the exact confirmed preview into an auditable Space ChangeSet.'}
                        </p>
                      </div>
                    </li>
                    <li className="grid grid-cols-[auto_1fr] gap-3 rounded-lg border border-[#e3eaf3] bg-white px-3.5 py-2.5">
                      <span className="font-mono text-xs font-semibold text-[#1b56e8]">04</span>
                      <div>
                        <code className="font-mono text-xs font-semibold text-[#182635]">wiki_search · wiki_get_page</code>
                        <p className="mt-0.5 text-xs leading-5 text-[#5a6978]">
                          {zh
                            ? '跨会话检索并读取已授权空间的最新页面、关联证据与结构化记忆。'
                            : 'Queries and reads authorized Space pages, provenance links, and memory across sessions.'}
                        </p>
                      </div>
                    </li>
                  </ol>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#dbe3ed] pt-3 text-xs text-[#5a6978]">
                  <span className="font-mono text-[11px]">Codex · Claude Code · OpenCode · Generic MCP</span>
                  <Link to="/guide/docs/architecture" className="font-medium text-[#174cd6] underline underline-offset-4 hover:text-[#123ba8]">
                    {zh ? '查看系统架构 →' : 'Architecture details →'}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 02: Six Core Capabilities Hairline Matrix */}
      <section className="border-b border-[#dbe3ed] bg-[#f7f9fc]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? '02 / 核心机制' : '02 / CAPABILITIES & BOUNDARIES'}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#182635]">
              {zh ? '围绕可审计协作构建的知识基础设施' : 'Built for verifiable, permission-governed knowledge work'}
            </h2>
          </div>

          <div className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-[#dbe3ed] bg-[#dbe3ed] md:grid-cols-2 lg:grid-cols-3">
            {capabilities.map((item) => (
              <div key={item.index} className="bg-white p-6">
                <span className="font-mono text-xs font-semibold text-[#1b56e8]">{item.index}</span>
                <h3 className="mt-2 text-base font-semibold text-[#182635]">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5a6978]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Band 03: Four-Stage Operational Workflow */}
      <section className="border-b border-[#dbe3ed] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-semibold text-[#1b56e8]">
                {zh ? '03 / 使用路径' : '03 / WORKFLOW'}
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#182635]">
                {zh ? '从建立空间到日常同步的四步闭环' : 'Four deterministic steps from Space setup to daily sync'}
              </h2>
            </div>
            <Link
              to="/guide"
              className="text-sm font-medium text-[#174cd6] underline underline-offset-4 hover:text-[#123ba8]"
            >
              {zh ? '查看完整图文指南 →' : 'Open step-by-step guide →'}
            </Link>
          </div>

          <ol className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-[#dbe3ed] bg-[#dbe3ed] sm:grid-cols-2 lg:grid-cols-4">
            {workflow.map((step) => (
              <li key={step.num} className="bg-[#f7f9fc] p-6">
                <span className="font-mono text-xs font-semibold text-[#1b56e8]">STEP {step.num}</span>
                <h3 className="mt-2 text-base font-semibold text-[#182635]">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#5a6978]">{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Editorial Footer */}
      <footer className="bg-[#f7f9fc]">
        <div className="mx-auto max-w-7xl space-y-4 px-4 py-8 text-sm text-[#5a6978] sm:px-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <BrandMark size={22} />
              <span className="font-semibold text-[#182635]">{t('brand.fullName')}</span>
              <span className="text-[#c6d2e1]">·</span>
              <span className="text-xs text-[#5a6978]">
                {zh ? '人与智能体共用的结构化知识空间' : 'Shared structured knowledge workspace for people and Agents'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#5a6978]">
              <Link to="/guide" className="hover:text-[#174cd6]">
                {zh ? '快速开始' : 'Quick Start'}
              </Link>
              <Link to="/guide/agent-onboard" className="hover:text-[#174cd6]">
                {zh ? 'Agent 自助接入' : 'Agent Onboard'}
              </Link>
              <Link to="/guide/obsidian" className="hover:text-[#174cd6]">
                {zh ? '连接 Obsidian' : 'Connect Obsidian'}
              </Link>
              <Link to="/guide/docs/security" className="hover:text-[#174cd6]">
                {zh ? '安全模型' : 'Security Model'}
              </Link>
              <Link to="/brand" className="hover:text-[#174cd6]">
                {zh ? '品牌与标志' : 'Brand & Mark'}
              </Link>
            </div>
          </div>
          <div
            data-quukk-family-homes="1"
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#dbe3ed]/80 pt-4 text-xs text-[#5a6978]"
          >
            <span className="font-medium text-[#182635]">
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
                className="hover:text-[#174cd6]"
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
