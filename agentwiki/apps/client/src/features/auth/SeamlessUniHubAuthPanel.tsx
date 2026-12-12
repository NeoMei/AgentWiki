import React, { useEffect, useState } from 'react';
import { ArrowRight, Building2, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, Smartphone, User } from 'lucide-react';
import api from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';

type AuthTab = 'login' | 'register' | 'forgot';
type LoginMethod = 'email_password' | 'phone_code' | 'email_code';
type RegisterType = 'phone' | 'email';
type FlowStep = 'form' | 'mfa' | 'account' | 'legacy_migration' | 'legacy_password';

interface AccountOption {
  id: string;
  name: string;
  kind: 'personal' | 'enterprise';
}

const REFERRAL_STORAGE_KEY = 'agentwiki.unihub.referral_code';

function readInitialReferralCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('ref')?.trim();
    if (fromUrl && /^[A-Za-z0-9]{6,16}$/.test(fromUrl)) {
      const upper = fromUrl.toUpperCase();
      sessionStorage.setItem(REFERRAL_STORAGE_KEY, upper);
      return upper;
    }
    const stored = sessionStorage.getItem(REFERRAL_STORAGE_KEY)?.trim();
    return stored && /^[A-Za-z0-9]{6,16}$/.test(stored) ? stored.toUpperCase() : '';
  } catch {
    return '';
  }
}

export const SeamlessUniHubAuthPanel: React.FC<{
  initialMode?: 'login' | 'register';
  initialEmail?: string;
  onAuthenticated: (token: string, user: any) => void;
}> = ({ initialMode = 'login', initialEmail = '', onAuthenticated }) => {
  const { language } = useLanguage();
  const zh = language === 'zh-CN';

  const [mode, setMode] = useState<AuthTab>(initialMode);
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('email_password');
  const [registerType, setRegisterType] = useState<RegisterType>('phone');
  const [forgotType, setForgotType] = useState<RegisterType>('phone');

  const [name, setName] = useState('');
  const [referralCode, setReferralCode] = useState(() => readInitialReferralCode());
  const [identifier, setIdentifier] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [verificationId, setVerificationId] = useState('');
  const [codeVerified, setCodeVerified] = useState(false);
  const [requirePassword, setRequirePassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Multi-step states
  const [step, setStep] = useState<FlowStep>('form');
  const [authorizationId, setAuthorizationId] = useState('');
  const [mfaFactors, setMfaFactors] = useState<Array<'Totp' | 'BackupCode'>>(['Totp']);
  const [mfaFactor, setMfaFactor] = useState<'Totp' | 'BackupCode'>('Totp');
  const [mfaCode, setMfaCode] = useState('');
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [linkToken, setLinkToken] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');

  const [sendingCode, setSendingCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const resetTransient = () => {
    setError('');
    setNotice('');
    setCode('');
    setVerificationId('');
    setCodeVerified(false);
    setRequirePassword(false);
    setStep('form');
  };

  const switchMode = (next: AuthTab) => {
    setMode(next);
    resetTransient();
  };

  const currentIdentifierType: 'phone' | 'email' =
    mode === 'register'
      ? registerType
      : mode === 'forgot'
        ? forgotType
        : loginMethod === 'phone_code'
          ? 'phone'
          : 'email';

  const extractApiError = (err: any, fallback: string) => {
    const data = err?.response?.data;
    if (data?.codeVerified) {
      setCodeVerified(true);
    }
    return data?.message || fallback;
  };

  const handleStepOutcome = (data: any) => {
    if (data?.status === 'issued' && data.access_token && data.user) {
      try { sessionStorage.removeItem(REFERRAL_STORAGE_KEY); } catch { /* ignore */ }
      onAuthenticated(data.access_token, data.user);
      return;
    }
    if (data?.status === 'password_reset') {
      setMode('login');
      setLoginMethod(currentIdentifierType === 'email' ? 'email_password' : 'phone_code');
      setPassword('');
      setCode('');
      setVerificationId('');
      setCodeVerified(false);
      setStep('form');
      setNotice(zh ? '密码已重置成功，请使用新密码登录。' : 'Password reset complete. Sign in with your new password.');
      return;
    }
    if (data?.status === 'mfa_required') {
      setAuthorizationId(data.authorizationId);
      const factors = Array.isArray(data.factors) && data.factors.length ? data.factors : ['Totp'];
      setMfaFactors(factors);
      setMfaFactor(factors[0]);
      setMfaCode('');
      setStep('mfa');
      setError('');
      return;
    }
    if (data?.status === 'account_required') {
      setAuthorizationId(data.authorizationId);
      setAccounts(data.accounts || []);
      setStep('account');
      setError('');
      return;
    }
    if (data?.status === 'legacy_migration_verification_required') {
      setVerificationId(data.verificationId);
      setMaskedEmail(data.maskedEmail || identifier);
      setRequirePassword(Boolean(data.requirePassword));
      setCooldown(Number(data.resendAfter || 60));
      setCode('');
      setCodeVerified(false);
      setStep('legacy_migration');
      setError('');
      setNotice(
        zh
          ? `已验证您的原天枢账号，验证码已发送至 ${data.maskedEmail || identifier}，输入后自动完成统一账号升级。`
          : `Original AgentWiki account verified. Enter the code sent to ${data.maskedEmail || identifier} to complete account upgrade.`,
      );
      return;
    }
    if (data?.status === 'legacy_password_required') {
      setLinkToken(data.linkToken);
      setMaskedEmail(data.maskedEmail || '');
      setLegacyPassword('');
      setStep('legacy_password');
      setError('');
      return;
    }
  };

  const handleSendCode = async () => {
    if (sendingCode || cooldown > 0) return;
    const trimmed = identifier.trim();
    if (!trimmed) {
      setError(
        currentIdentifierType === 'phone'
          ? (zh ? '请先输入手机号码' : 'Please enter your phone number')
          : (zh ? '请先输入邮箱地址' : 'Please enter your email address'),
      );
      return;
    }
    setSendingCode(true);
    setError('');
    setNotice('');
    try {
      if (verificationId && !codeVerified) {
        const res = await api.post('/auth/unihub/seamless/code/resend', { verificationId });
        setCooldown(Number(res.data?.resendAfter || 60));
        setNotice(zh ? '验证码已重新发送，请注意查收' : 'Verification code resent');
      } else {
        const intent = mode === 'register' ? 'register' : mode === 'forgot' ? 'forgot_password' : 'login';
        const res = await api.post('/auth/unihub/seamless/code/send', {
          intent,
          identifierType: currentIdentifierType,
          identifier: trimmed,
          ...(intent === 'register' && referralCode.trim() ? { referralCode: referralCode.trim().toUpperCase() } : {}),
        });
        setVerificationId(res.data.verificationId);
        setRequirePassword(Boolean(res.data.requirePassword || mode === 'register' || mode === 'forgot'));
        setCooldown(Number(res.data.resendAfter || 60));
        setCodeVerified(false);
        setNotice(
          currentIdentifierType === 'phone'
            ? (zh ? '短信验证码已发送，请查看手机' : 'SMS verification code sent')
            : (zh ? '邮箱验证码已发送，请查收邮件' : 'Email verification code sent'),
        );
      }
    } catch (err: any) {
      setError(extractApiError(err, zh ? '发送验证码失败，请重试' : 'Failed to send verification code'));
    } finally {
      setSendingCode(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (mode === 'login' && loginMethod === 'email_password') {
      if (!identifier.trim() || !password) {
        setError(zh ? '请输入邮箱和密码' : 'Please enter your email and password');
        return;
      }
      setSubmitting(true);
      try {
        const res = await api.post('/auth/unihub/seamless/login', {
          identifierType: 'email',
          identifier: identifier.trim(),
          password,
        });
        handleStepOutcome(res.data);
      } catch (err: any) {
        setError(extractApiError(err, zh ? '登录失败，请检查账号密码' : 'Sign in failed'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!verificationId) {
      setError(zh ? '请先点击“获取验证码”' : 'Please request a verification code first');
      return;
    }
    if (!codeVerified && !code.trim()) {
      setError(zh ? '请输入收到的验证码' : 'Please enter the verification code');
      return;
    }
    const needsPwd = requirePassword || mode === 'register' || mode === 'forgot';
    if (needsPwd && !password) {
      setError(zh ? '请设置至少 8 位安全密码' : 'Please enter a password (at least 8 characters)');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/auth/unihub/seamless/code/verify', {
        verificationId,
        ...(codeVerified ? {} : { code: code.trim() }),
        ...(needsPwd ? { password } : {}),
        ...(mode === 'register' && name.trim() ? { name: name.trim() } : {}),
        ...(mode === 'register' && referralCode.trim() ? { referralCode: referralCode.trim().toUpperCase() } : {}),
      });
      handleStepOutcome(res.data);
    } catch (err: any) {
      setError(extractApiError(err, zh ? '验证未通过，请检查输入后重试' : 'Verification failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLegacyMigrationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!codeVerified && !code.trim()) {
      setError(zh ? '请输入邮箱收到的验证码' : 'Please enter the email verification code');
      return;
    }
    if (requirePassword && !password) {
      setError(zh ? '请设置统一账号密码' : 'Please set a password');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/auth/unihub/seamless/code/verify', {
        verificationId,
        ...(codeVerified ? {} : { code: code.trim() }),
        ...(requirePassword ? { password } : {}),
      });
      handleStepOutcome(res.data);
    } catch (err: any) {
      setError(extractApiError(err, zh ? '升级验证失败，请核对后重试' : 'Account upgrade verification failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLegacyPasswordBind = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !legacyPassword) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/auth/unihub/seamless/bind-legacy', {
        linkToken,
        password: legacyPassword,
      });
      handleStepOutcome(res.data);
    } catch (err: any) {
      setError(extractApiError(err, zh ? '原密码校验未通过，请重试' : 'Original password verification failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !mfaCode.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/auth/unihub/seamless/mfa', {
        authorizationId,
        factor: mfaFactor,
        code: mfaCode.trim(),
      });
      handleStepOutcome(res.data);
    } catch (err: any) {
      setError(extractApiError(err, zh ? '两步验证码无效，请重试' : 'Invalid MFA code'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectAccount = async (accountId: string) => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/auth/unihub/seamless/authorize', {
        authorizationId,
        accountId,
      });
      handleStepOutcome(res.data);
    } catch (err: any) {
      setError(extractApiError(err, zh ? '选择计费账户失败，请重试' : 'Account selection failed'));
    } finally {
      setSubmitting(false);
    }
  };

  if (step === 'mfa') {
    return (
      <form onSubmit={handleMfaSubmit} className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          <ShieldCheck size={18} className="text-blue-600" />
          <span>{zh ? '两步安全验证' : 'Two-Factor Verification'}</span>
        </div>
        {error ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">{error}</div> : null}
        {mfaFactors.length > 1 ? (
          <div className="flex gap-2">
            {mfaFactors.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setMfaFactor(f)}
                className={`flex-1 rounded-lg border py-1.5 text-xs font-medium ${mfaFactor === f ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600'}`}
              >
                {f === 'BackupCode' ? (zh ? '备用恢复码' : 'Backup Code') : (zh ? '动态口令 (TOTP)' : 'Authenticator')}
              </button>
            ))}
          </div>
        ) : null}
        <input
          type="text"
          autoFocus
          placeholder={zh ? '输入动态验证码' : 'Enter verification code'}
          value={mfaCode}
          onChange={(e) => setMfaCode(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <div className="flex gap-2">
          <button type="button" onClick={resetTransient} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
            {zh ? '返回' : 'Back'}
          </button>
          <button type="submit" disabled={submitting} className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {submitting ? (zh ? '验证中…' : 'Verifying...') : (zh ? '确认登录' : 'Verify & Sign In')}
          </button>
        </div>
      </form>
    );
  }

  if (step === 'account') {
    return (
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-semibold text-gray-900">
            {zh ? '选择本次使用的计费空间账户' : 'Choose Billing Account'}
          </h3>
          <p className="mt-1 text-xs text-gray-500">
            {zh ? 'AI 写作助手的积分额度将从所选账户结算' : 'AI assistant usage will be billed to the selected account'}
          </p>
        </div>
        {error ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">{error}</div> : null}
        <div className="space-y-2">
          {accounts.map((acc) => (
            <button
              key={acc.id}
              type="button"
              disabled={submitting}
              onClick={() => void handleSelectAccount(acc.id)}
              className="flex w-full items-center justify-between rounded-xl border border-[#dbe3ed] bg-white p-3.5 text-left transition hover:border-[#9ebcf9] hover:bg-[#f5f8ff] disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eaf1ff] text-[#1b56e8]">
                  {acc.kind === 'enterprise' ? <Building2 size={17} /> : <User size={17} />}
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">{acc.name}</p>
                  <p className="text-xs text-gray-500">
                    {acc.kind === 'enterprise' ? (zh ? '企业团队账户' : 'Enterprise Account') : (zh ? '个人账户' : 'Personal Account')}
                  </p>
                </div>
              </div>
              <ArrowRight size={16} className="text-gray-400" />
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (step === 'legacy_migration') {
    return (
      <form onSubmit={handleLegacyMigrationSubmit} className="space-y-4">
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
          {notice || (zh ? `验证码已发送至 ${maskedEmail}，验证后自动保留您原有的全部空间、文档与同步凭证。` : `Enter the code sent to ${maskedEmail} to link your existing workspace.`)}
        </div>
        {error ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">{error}</div> : null}
        {!codeVerified ? (
          <div className="flex gap-2">
            <input
              type="text"
              autoFocus
              placeholder={zh ? '输入 6 位邮箱验证码' : '6-digit email code'}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="flex-1 rounded-lg border border-gray-300 px-4 py-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              disabled={sendingCode || cooldown > 0}
              onClick={() => void handleSendCode()}
              className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {cooldown > 0 ? `${cooldown}s` : (zh ? '重新发送' : 'Resend')}
            </button>
          </div>
        ) : null}
        {requirePassword ? (
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              {codeVerified
                ? (zh ? '验证码已通过，请设置符合安全规则的新密码（8 位以上含字母数字）' : 'Code verified. Set a strong password (8+ chars with letters & digits)')
                : (zh ? '统一账号登录密码（默认已填入原密码，也可修改）' : 'Account password')}
            </label>
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        ) : null}
        <div className="flex gap-2">
          <button type="button" onClick={resetTransient} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
            {zh ? '返回' : 'Back'}
          </button>
          <button type="submit" disabled={submitting} className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {submitting ? (zh ? '验证并进入空间…' : 'Completing...') : (zh ? '完成验证并进入工作台' : 'Complete & Enter Workspace')}
          </button>
        </div>
      </form>
    );
  }

  if (step === 'legacy_password') {
    return (
      <form onSubmit={handleLegacyPasswordBind} className="space-y-4">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          {zh
            ? `检测到邮箱 ${maskedEmail} 存在未关联的原天枢空间。为保护数据安全，请核验一次原天枢密码，后续即可免密/验证码直连。`
            : `An existing AgentWiki account (${maskedEmail}) was found. Confirm your original AgentWiki password once to link your spaces.`}
        </div>
        {error ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">{error}</div> : null}
        <input
          type="password"
          autoFocus
          placeholder={zh ? '输入原天枢账号密码' : 'Original AgentWiki password'}
          value={legacyPassword}
          onChange={(e) => setLegacyPassword(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <div className="flex gap-2">
          <button type="button" onClick={resetTransient} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
            {zh ? '返回' : 'Back'}
          </button>
          <button type="submit" disabled={submitting || !legacyPassword} className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {submitting ? (zh ? '关联中…' : 'Linking...') : (zh ? '确认关联并进入工作台' : 'Confirm & Enter Workspace')}
          </button>
        </div>
      </form>
    );
  }

  const isCodeFlow = mode !== 'login' || loginMethod !== 'email_password';
  const needsPasswordInput =
    (mode === 'login' && loginMethod === 'email_password')
    || mode === 'register'
    || mode === 'forgot'
    || requirePassword;

  return (
    <div>
      {/* Top Tabs */}
      {mode !== 'forgot' ? (
        <div role="tablist" aria-label={zh ? '账户操作' : 'Account action'} className="mb-4 flex gap-1 rounded-[10px] bg-[#edf2f8] p-1">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => switchMode('login')}
            className={`flex-1 rounded-[8px] py-1.5 text-sm font-medium transition ${mode === 'login' ? 'bg-white text-[#182635] shadow-xs' : 'text-[#5a6978] hover:text-[#182635]'}`}
          >
            {zh ? '登录' : 'Sign In'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => switchMode('register')}
            className={`flex-1 rounded-[8px] py-1.5 text-sm font-medium transition ${mode === 'register' ? 'bg-white text-[#182635] shadow-xs' : 'text-[#5a6978] hover:text-[#182635]'}`}
          >
            {zh ? '注册' : 'Register'}
          </button>
        </div>
      ) : (
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#182635]">{zh ? '找回并重置密码' : 'Reset Password'}</h3>
          <button type="button" onClick={() => switchMode('login')} className="text-xs text-[#174cd6] hover:underline">
            {zh ? '返回登录' : 'Back to sign in'}
          </button>
        </div>
      )}

      {/* Sub-method Selector */}
      {mode === 'login' ? (
        <div className="mb-4 grid grid-cols-3 gap-1 rounded-[10px] border border-[#dbe3ed] bg-[#f7f9fc] p-1 text-xs">
          <button
            type="button"
            onClick={() => { setLoginMethod('email_password'); resetTransient(); }}
            className={`flex items-center justify-center gap-1 rounded-[7px] py-1.5 font-medium transition ${loginMethod === 'email_password' ? 'bg-[#eaf1ff] text-[#174cd6]' : 'text-[#5a6978] hover:text-[#182635]'}`}
          >
            <Lock size={12} />
            {zh ? '邮箱密码' : 'Password'}
          </button>
          <button
            type="button"
            onClick={() => { setLoginMethod('phone_code'); resetTransient(); }}
            className={`flex items-center justify-center gap-1 rounded-[7px] py-1.5 font-medium transition ${loginMethod === 'phone_code' ? 'bg-[#eaf1ff] text-[#174cd6]' : 'text-[#5a6978] hover:text-[#182635]'}`}
          >
            <Smartphone size={12} />
            {zh ? '手机验证码' : 'SMS Code'}
          </button>
          <button
            type="button"
            onClick={() => { setLoginMethod('email_code'); resetTransient(); }}
            className={`flex items-center justify-center gap-1 rounded-[7px] py-1.5 font-medium transition ${loginMethod === 'email_code' ? 'bg-[#eaf1ff] text-[#174cd6]' : 'text-[#5a6978] hover:text-[#182635]'}`}
          >
            <Mail size={12} />
            {zh ? '邮箱验证码' : 'Email Code'}
          </button>
        </div>
      ) : (
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-[10px] border border-[#dbe3ed] bg-[#f7f9fc] p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              if (mode === 'register') setRegisterType('phone'); else setForgotType('phone');
              resetTransient();
            }}
            className={`flex items-center justify-center gap-1 rounded-[7px] py-1.5 font-medium transition ${currentIdentifierType === 'phone' ? 'bg-[#eaf1ff] text-[#174cd6]' : 'text-[#5a6978] hover:text-[#182635]'}`}
          >
            <Smartphone size={12} />
            {zh ? '手机号码' : 'Phone'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode === 'register') setRegisterType('email'); else setForgotType('email');
              resetTransient();
            }}
            className={`flex items-center justify-center gap-1 rounded-[7px] py-1.5 font-medium transition ${currentIdentifierType === 'email' ? 'bg-[#eaf1ff] text-[#174cd6]' : 'text-[#5a6978] hover:text-[#182635]'}`}
          >
            <Mail size={12} />
            {zh ? '电子邮箱' : 'Email'}
          </button>
        </div>
      )}

      {error ? (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      <form onSubmit={handleFormSubmit} noValidate className="space-y-3">
        {mode === 'register' ? (
          <input
            type="text"
            placeholder={zh ? '显示名称（选填）' : 'Display name (optional)'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={submitting}
            className="w-full rounded-[10px] border border-[#dbe3ed] bg-white px-3.5 py-2.5 text-sm text-[#182635] placeholder-[#8796a8] transition focus:border-[#1b56e8] focus:outline-none focus:ring-2 focus:ring-[#1b56e8]/15"
          />
        ) : null}

        <input
          type={currentIdentifierType === 'email' ? 'email' : 'tel'}
          aria-label={currentIdentifierType === 'phone' ? (zh ? '手机号码' : 'Phone number') : (zh ? '邮箱地址' : 'Email')}
          placeholder={
            currentIdentifierType === 'phone'
              ? (zh ? '请输入手机号码' : 'Phone number')
              : (zh ? '请输入邮箱（支持原天枢邮箱直接登录）' : 'Email address')
          }
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            setError('');
            if (verificationId) {
              setVerificationId('');
              setCodeVerified(false);
            }
          }}
          disabled={submitting || codeVerified}
          className="w-full rounded-[10px] border border-[#dbe3ed] bg-white px-3.5 py-2.5 text-sm text-[#182635] placeholder-[#8796a8] transition focus:border-[#1b56e8] focus:outline-none focus:ring-2 focus:ring-[#1b56e8]/15"
        />

        {isCodeFlow && !codeVerified ? (
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              aria-label={zh ? '验证码' : 'Verification code'}
              placeholder={zh ? '请输入 6 位验证码' : '6-digit code'}
              value={code}
              onChange={(e) => { setCode(e.target.value); setError(''); }}
              disabled={submitting}
              className="min-w-0 flex-1 rounded-[10px] border border-[#dbe3ed] bg-white px-3.5 py-2.5 text-sm text-[#182635] placeholder-[#8796a8] transition focus:border-[#1b56e8] focus:outline-none focus:ring-2 focus:ring-[#1b56e8]/15"
            />
            <button
              type="button"
              disabled={sendingCode || cooldown > 0 || submitting}
              onClick={() => void handleSendCode()}
              className="shrink-0 rounded-[10px] border border-[#c5d8ff] bg-[#eaf1ff] px-3.5 py-2 text-xs font-medium text-[#174cd6] transition hover:bg-[#dce8ff] disabled:opacity-50"
            >
              {sendingCode
                ? (zh ? '发送中…' : 'Sending...')
                : cooldown > 0
                  ? `${cooldown}s`
                  : verificationId
                    ? (zh ? '重新获取' : 'Resend')
                    : (zh ? '获取验证码' : 'Send Code')}
            </button>
          </div>
        ) : null}

        {isCodeFlow && codeVerified ? (
          <p className="text-xs text-emerald-700 flex items-center gap-1">
            <CheckCircle2 size={14} />
            {zh ? '验证码已校验通过，请设置符合安全要求的密码后提交' : 'Code verified. Set a compliant password below to finish.'}
          </p>
        ) : null}

        {needsPasswordInput ? (
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              aria-label={zh ? '密码' : 'Password'}
              placeholder={
                mode === 'forgot'
                  ? (zh ? '请设置新密码（8 位以上含字母与数字）' : 'New password (8+ chars)')
                  : mode === 'register'
                    ? (zh ? '设置登录密码（8 位以上含字母与数字）' : 'Create password (8+ chars)')
                    : (zh ? '请输入密码' : 'Password')
              }
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(''); }}
              disabled={submitting}
              className="w-full rounded-[10px] border border-[#dbe3ed] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#182635] placeholder-[#8796a8] transition focus:border-[#1b56e8] focus:outline-none focus:ring-2 focus:ring-[#1b56e8]/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? (zh ? '隐藏密码' : 'Hide password') : (zh ? '显示密码' : 'Show password')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#7c8c9e] hover:text-[#3d4d5e]"
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        ) : null}

        {mode === 'login' && loginMethod === 'email_password' ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => { setForgotType('email'); switchMode('forgot'); }}
              className="text-xs text-[#174cd6] hover:underline"
            >
              {zh ? '忘记密码？' : 'Forgot password?'}
            </button>
          </div>
        ) : null}

        {mode === 'register' ? (
          <input
            type="text"
            maxLength={16}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-label={zh ? '分销码（选填）' : 'Referral code (optional)'}
            placeholder={zh ? '分销码 / 邀请码（选填，仅首次注册可绑定）' : 'Referral code (optional, new accounts only)'}
            value={referralCode}
            onChange={(e) => { setReferralCode(e.target.value); setError(''); }}
            disabled={submitting}
            className="w-full rounded-[10px] border border-[#dbe3ed] bg-white px-3.5 py-2.5 text-sm text-[#182635] placeholder-[#8796a8] transition focus:border-[#1b56e8] focus:outline-none focus:ring-2 focus:ring-[#1b56e8]/15"
          />
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#1b56e8] py-2.5 text-sm font-medium text-white transition hover:bg-[#1445c4] disabled:opacity-50"
        >
          {submitting ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>{zh ? '处理中…' : 'Processing...'}</span>
            </>
          ) : (
            <>
              <span>
                {mode === 'login'
                  ? (zh ? '登录工作台' : 'Sign In')
                  : mode === 'register'
                    ? (zh ? '注册并进入天枢' : 'Create Account')
                    : (zh ? '确认重置密码' : 'Reset Password')}
              </span>
              <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>
    </div>
  );
};
