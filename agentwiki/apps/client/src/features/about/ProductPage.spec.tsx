import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../../api/client';
import { LanguageProvider } from '../../context/LanguageContext';
import { OnboardDevicePage } from './OnboardDevicePage';
import { ProductPage } from './ProductPage';

const login = vi.fn();
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ token: null, login }),
}));

vi.mock('../../api/client', () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));

const LocationProbe = () => {
  const location = useLocation();
  return <p>{location.pathname + location.search}</p>;
};

const registrationForm = (language: 'zh-CN' | 'en' = 'zh-CN') => {
  localStorage.setItem('agentwiki.language.v1', language);
  const zh = language === 'zh-CN';
  render(<LanguageProvider><MemoryRouter><ProductPage /></MemoryRouter></LanguageProvider>);
  fireEvent.click(screen.getByRole('tab', { name: zh ? '切换到注册' : 'Switch to register' }));
  fireEvent.change(screen.getByLabelText(zh ? '名称' : 'Name'), { target: { value: 'Tester' } });
  fireEvent.change(screen.getByLabelText(zh ? '邮箱' : 'Email'), { target: { value: 'tester@example.com' } });
  fireEvent.change(screen.getByLabelText(zh ? '密码' : 'Password'), { target: { value: 'Password1' } });
  return {
    email: screen.getByLabelText(zh ? '邮箱' : 'Email'),
    submit: screen.getByRole('button', { name: zh ? '注册' : 'Register' }),
  };
};

describe('product authentication validation order', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.setItem('agentwiki.language.v1', 'en'); });

  it('uses custom validation for the actual entry form and focuses in visual field order', async () => {
    const { container } = render(<LanguageProvider><MemoryRouter><ProductPage /></MemoryRouter></LanguageProvider>);
    const signIn = await screen.findByRole('button', { name: 'Sign in' });
    expect(container.querySelector('form')).toHaveAttribute('novalidate');
    fireEvent.click(signIn);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email address');
    expect(screen.getByLabelText('Email')).toHaveFocus();
    fireEvent.click(screen.getByRole('tab', { name: 'Switch to register' }));
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your name');
    expect(screen.getByLabelText('Name')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Tester' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByLabelText('Email')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tester@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your password');
    expect(screen.getByLabelText('Password')).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();
  });

  it.each(['a@b..com', 'a@-b.com', 'a@b_.com', 'a,b@example.com', 'a<b@example.com', 'a..b@example.com', '.a@example.com', 'a.@example.com'])('rejects invalid email at the actual login and registration entry: %s', async value => {
    const { email, submit } = registrationForm('en');
    fireEvent.change(email, { target: { value } });
    fireEvent.click(submit);
    expect(email).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address');
    fireEvent.click(screen.getByRole('tab', { name: 'Switch to sign in' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address');
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('ProductPage workspace intent', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('agentwiki.language.v1', 'zh-CN');
    Element.prototype.scrollIntoView = vi.fn();
    login.mockReset();
    vi.mocked(api.post).mockReset();
  });

  it('explains the redirect and focuses email', async () => {
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/?intent=workspace#login']}>
          <ProductPage />
        </MemoryRouter>
      </LanguageProvider>,
    );

    expect(screen.getByText('登录后进入工作台。')).toBeInTheDocument();
    expect(await screen.findByPlaceholderText('邮箱')).toHaveFocus();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: '天枢' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '首页' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: '主导航' })).getByRole('link', { name: '使用指南' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '工作台' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '邮箱' })).toHaveFocus();
    expect(screen.getByLabelText('密码')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '切换到登录' })).toHaveAttribute('aria-selected', 'true');
  });

  it('associates registration validation with the password field', async () => {
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/?intent=workspace#login']}>
          <ProductPage />
        </MemoryRouter>
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('tab', { name: '切换到注册' }));
    fireEvent.change(screen.getByLabelText('名称'), { target: { value: 'Neo' } });
    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'neo@example.com' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: '注册' }));

    const password = screen.getByLabelText('密码');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription('密码至少需要 8 个字符');
  });

  it.each([
    ['name', 'Neo Mei', 'Password1', '名称不能包含空格。'],
    ['password', 'Neo', 'Password 1', '密码不能包含空格。'],
  ] as const)('blocks registration %s whitespace before sending a request', (field, name, password, expected) => {
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/?intent=workspace#login']}>
          <ProductPage />
        </MemoryRouter>
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('tab', { name: '切换到注册' }));
    fireEvent.change(screen.getByLabelText('名称'), { target: { value: name } });
    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'neo@example.com' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: '注册' }));

    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(expected);
    expect(field === 'name'
      ? screen.getByLabelText('名称')
      : screen.getByLabelText('密码')).toHaveAttribute('aria-invalid', 'true');
  });

  it('uses in-page validation for an empty password instead of a browser prompt', async () => {
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/?intent=workspace#login']}>
          <ProductPage />
        </MemoryRouter>
      </LanguageProvider>,
    );
    fireEvent.change(await screen.findByPlaceholderText('邮箱'), { target: { value: 'neo@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '登录' }));

    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('请输入密码。');
    expect(screen.getByLabelText('密码')).toHaveFocus();
  });

  it('implements keyboard navigation and panel association for the auth tabs', () => {
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/']}>
          <ProductPage />
        </MemoryRouter>
      </LanguageProvider>,
    );

    const loginTab = screen.getByRole('tab', { name: '切换到登录' });
    const registerTab = screen.getByRole('tab', { name: '切换到注册' });
    loginTab.focus();
    fireEvent.keyDown(loginTab, { key: 'ArrowRight' });

    expect(registerTab).toHaveFocus();
    expect(registerTab).toHaveAttribute('aria-selected', 'true');
    expect(registerTab).toHaveAttribute('tabindex', '0');
    expect(loginTab).toHaveAttribute('tabindex', '-1');
    expect(registerTab).toHaveAttribute('aria-controls', 'product-auth-panel');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'product-auth-tab-register');

    fireEvent.keyDown(registerTab, { key: 'Home' });
    expect(loginTab).toHaveFocus();
    expect(loginTab).toHaveAttribute('aria-selected', 'true');
  });

  it.each(['login', 'register'] as const)('returns to device authorization after %s', async (mode) => {
    vi.mocked(api.post).mockResolvedValue({
      data: { access_token: 'human-token', user: { id: 'user-1' } },
    });
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/?intent=onboard&returnTo=%2Fonboard%2Fdevice%3Fuser_code%3DABCD-EFGH#login']}>
          <Routes>
            <Route path="/" element={<ProductPage />} />
            <Route path="/onboard/device" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>,
    );

    expect(screen.getByText('登录或注册后返回连接授权页面。')).toBeInTheDocument();
    if (mode === 'register') {
      fireEvent.click(screen.getByRole('tab', { name: '切换到注册' }));
      fireEvent.change(screen.getByPlaceholderText('名称'), { target: { value: 'Neo' } });
    }
    fireEvent.change(await screen.findByPlaceholderText('邮箱'), { target: { value: 'neo@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('密码'), { target: { value: 'Password1' } });
    fireEvent.click(screen.getByRole('button', { name: mode === 'login' ? '登录' : '注册' }));

    await waitFor(() => expect(screen.getByText('/onboard/device?user_code=ABCD-EFGH')).toBeInTheDocument());
    expect(api.post).toHaveBeenCalledWith(
      mode === 'login' ? '/auth/login' : '/auth/register',
      mode === 'login'
        ? { email: 'neo@example.com', password: 'Password1' }
        : { email: 'neo@example.com', password: 'Password1', name: 'Neo' },
    );
  });

  it.each([['zh-CN','login'],['zh-CN','register'],['en','login'],['en','register']] as const)('preserves Obsidian device context through %s %s', async (language, mode) => {
    const zh = language === 'zh-CN';
    localStorage.setItem('agentwiki.language.v1',language);
    vi.mocked(api.get).mockResolvedValue({data:{clientType:'obsidian',purpose:'obsidian-connect',packageVersion:'0.4.0',status:'pending',expiresAt:'2099-01-01T00:00:00Z'}});
    vi.mocked(api.post).mockResolvedValue({data:{access_token:'human-token',user:{id:'user-1'}}});
    render(<LanguageProvider><MemoryRouter initialEntries={['/onboard/device?user_code=ABCD-EFGH']}><Routes>
      <Route path="/" element={<ProductPage/>}/>
      <Route path="/onboard/device" element={<><OnboardDevicePage/><LocationProbe/></>}/>
    </Routes></MemoryRouter></LanguageProvider>);
    fireEvent.click(await screen.findByRole('link',{name:zh?'登录或注册后授权':'Sign in or register to authorize'}));
    expect(screen.getByText(zh?'登录或注册后返回连接授权页面。':'Sign in or register to return to connection authorization.')).toBeVisible();
    if(mode === 'register') {
      fireEvent.click(screen.getByRole('tab',{name:zh?'切换到注册':'Switch to register'}));
      fireEvent.change(screen.getByPlaceholderText(zh?'名称':'Name'),{target:{value:'Fixture'}});
    }
    fireEvent.change(await screen.findByPlaceholderText(zh?'邮箱':'Email'),{target:{value:'fixture@example.invalid'}});
    fireEvent.change(screen.getByPlaceholderText(zh?'密码':'Password'),{target:{value:'Password1'}});
    fireEvent.click(screen.getByRole('button',{name:zh?(mode==='login'?'登录':'注册'):(mode==='login'?'Sign in':'Register')}));
    expect(await screen.findByRole('heading',{name:zh?'连接 Obsidian':'Connect Obsidian'})).toBeInTheDocument();
    expect(screen.getByText('/onboard/device?user_code=ABCD-EFGH')).toBeInTheDocument();
  });

  it('ignores an unsafe return target after login', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: { access_token: 'human-token', user: { id: 'user-1' } },
    });
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/?intent=onboard&returnTo=https%3A%2F%2Fevil.example#login']}>
          <Routes>
            <Route path="/" element={<ProductPage />} />
            <Route path="/dashboard" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>,
    );

    fireEvent.change(await screen.findByPlaceholderText('邮箱'), { target: { value: 'neo@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('密码'), { target: { value: 'Password1' } });
    fireEvent.click(screen.getByRole('button', { name: '登录' }));
    await waitFor(() => expect(screen.getByText('/dashboard')).toBeInTheDocument());
  });

  it('localizes authentication errors on the actual landing-page login form', async () => {
    vi.mocked(api.post).mockRejectedValue({ response: { status: 401, data: {
      code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid credentials',
    } } });
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/?intent=workspace#login']}>
          <ProductPage />
        </MemoryRouter>
      </LanguageProvider>,
    );

    fireEvent.change(await screen.findByPlaceholderText('邮箱'), { target: { value: 'wrong@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('密码'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: '登录' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('邮箱或密码错误');
    expect(screen.queryByText('Invalid credentials')).not.toBeInTheDocument();
  });

  it.each(['zh-CN', 'en'] as const)('explains duplicate email and preserves it when switching to login in %s', async (language) => {
    vi.mocked(api.post).mockRejectedValue({ response: { status: 409, data: { code: 'AUTH_EMAIL_IN_USE' } } });
    const { email, submit } = registrationForm(language);
    fireEvent.click(submit);
    const expected = language === 'zh-CN' ? '该邮箱已注册，请登录。' : 'This email is already registered. Please sign in.';
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription(expect.stringContaining(expected));
    expect(email).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: language === 'zh-CN' ? '去登录' : 'Go to sign in' }));
    expect(screen.getByRole('tab', { name: language === 'zh-CN' ? '切换到登录' : 'Switch to sign in' })).toHaveAttribute('aria-selected', 'true');
    expect(email).toHaveValue('tester@example.com');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each(['missing-at', 'tester@example', 'tester@example.', 'tester@example.c', ''])('blocks malformed registration email %s before sending a request', (value) => {
    const { email, submit } = registrationForm();
    fireEvent.change(email, { target: { value } });
    fireEvent.click(submit);
    expect(api.post).not.toHaveBeenCalled();
    expect(email).toHaveAccessibleDescription(value ? '请输入有效的邮箱地址，例如 name@example.com。' : '请输入邮箱。');
    expect(email).toHaveFocus();
    fireEvent.change(email, { target: { value: 'fixed@example.com' } });
    expect(email).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each(['zh-CN', 'en'] as const)('validates login email locally and renders server email errors in %s', async (language) => {
    const zh = language === 'zh-CN';
    registrationForm(language);
    fireEvent.click(screen.getByRole('tab', { name: zh ? '切换到登录' : 'Switch to sign in' }));
    const submit = await screen.findByRole('button', { name: zh ? '登录' : 'Sign in' });
    const loginEmail = screen.getByLabelText(zh ? '邮箱' : 'Email');
    fireEvent.change(loginEmail, { target: { value: 'billy_7608@163.c' } });
    fireEvent.click(submit);
    const expected = zh ? '请输入有效的邮箱地址，例如 name@example.com。' : 'Enter a valid email address, such as name@example.com.';
    expect(api.post).not.toHaveBeenCalled();
    expect(loginEmail).toHaveAccessibleDescription(expected);
    expect(loginEmail).toHaveFocus();
    fireEvent.change(loginEmail, { target: { value: 'name+tag@sub.example.technology' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    vi.mocked(api.post).mockRejectedValue({ response: { status: 400, data: { code: 'BAD_REQUEST', message: 'email must be an email' } } });
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(api.post).toHaveBeenCalledWith('/auth/login', { email: 'name+tag@sub.example.technology', password: 'Password1' });
    expect(loginEmail).toHaveAccessibleDescription(expected);
    expect(screen.queryByRole('button', { name: zh ? '去登录' : 'Go to sign in' })).not.toBeInTheDocument();
  });

  it('localizes native login-email validation without sending a request', async () => {
    registrationForm();
    fireEvent.click(screen.getByRole('tab', { name: '切换到登录' }));
    const email = await screen.findByLabelText('邮箱');
    fireEvent.change(email, { target: { value: 'missing-at' } });
    fireEvent.click(screen.getByRole('button', { name: '登录' }));
    expect(api.post).not.toHaveBeenCalled();
    expect(email).toHaveAccessibleDescription('请输入有效的邮箱地址，例如 name@example.com。');
  });

  it.each(['zh-CN', 'en'] as const)('renders the server email-validation fallback at the field in %s', async (language) => {
    vi.mocked(api.post).mockRejectedValue({ response: { status: 400, data: { code: 'BAD_REQUEST', message: 'email must be an email' } } });
    const { email, submit } = registrationForm(language);
    fireEvent.click(submit);
    const expected = language === 'zh-CN' ? '请输入有效的邮箱地址，例如 name@example.com。' : 'Enter a valid email address, such as name@example.com.';
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(email).toHaveAccessibleDescription(expected);
    expect(screen.queryByText('email must be an email')).not.toBeInTheDocument();
  });

  it('handles the deployed legacy duplicate-email response', async () => {
    vi.mocked(api.post).mockRejectedValue({ response: { status: 409, data: { code: 'RESOURCE_CONFLICT', message: 'Email already in use' } } });
    const { submit } = registrationForm();
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('该邮箱已注册，请登录。');
  });

  it.each([
    [400, 'BAD_REQUEST', 'name must be a string', '注册失败'],
    [409, 'RESOURCE_CONFLICT', 'Other conflict', '该项目与已有资源冲突'],
    [429, 'AUTH_RATE_LIMITED', 'Too many requests', '请求过于频繁'],
  ])('retains the shared fallback for non-email errors %s / %s', async (status, code, message, expected) => {
    vi.mocked(api.post).mockRejectedValue({ response: { status, data: { code, message } } });
    const { email, submit } = registrationForm();
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(email).toHaveAttribute('aria-invalid', 'false');
  });

  it('presents the dual-surface workspace and MCP architecture without legacy marketing clichés or WYSIWYG claims', () => {
    render(<LanguageProvider><MemoryRouter><ProductPage /></MemoryRouter></LanguageProvider>);

    expect(screen.getByRole('heading', { name: /把团队文档与代码上下文，整理成智能体可读可审的知识库/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '接入本地 Agent' })).toHaveAttribute('href', '/guide/agent-onboard');
    expect(screen.getByRole('link', { name: '阅读使用指南' })).toHaveAttribute('href', '/guide');
    expect(screen.getByText(/stdio MCP · agentwiki/)).toBeInTheDocument();

    const text = document.body.textContent || '';
    expect(text).not.toMatch(/实时预览，所见即所得|多 Agent 协作的共同大脑|协作涌现|智慧涌现|技术栈/);
  });

  it('renders real product screenshots across all showcase tabs and verifies every asset exists on disk', () => {
    const publicDir = resolve(__dirname, '../../../public');
    for (const name of [
      'workspace-zh.png', 'workspace-en.png',
      'graph-zh.png', 'graph-en.png',
      'search-zh.png', 'search-en.png',
      'review-zh.png', 'review-en.png',
      'members-zh.png', 'members-en.png',
    ]) {
      expect(existsSync(resolve(publicDir, 'screenshots/product', name)), `Missing screenshot: ${name}`).toBe(true);
    }

    render(<LanguageProvider><MemoryRouter><ProductPage /></MemoryRouter></LanguageProvider>);

    expect(screen.getByAltText(/天枢 AgentWiki 真实工作台页面/)).toHaveAttribute('src', '/screenshots/product/workspace-zh.png');

    // Switch to real Knowledge Graph screenshot
    fireEvent.click(screen.getByRole('tab', { name: /空间知识图谱/ }));
    expect(screen.getByAltText(/天枢 AgentWiki 真实知识图谱界面/)).toHaveAttribute('src', '/screenshots/product/graph-zh.png');

    // Switch to real ChangeSet Review screenshot and open lightbox
    fireEvent.click(screen.getByRole('tab', { name: /变更集审核流/ }));
    expect(screen.getByAltText(/天枢 AgentWiki 真实变更集审核界面/)).toHaveAttribute('src', '/screenshots/product/review-zh.png');
    fireEvent.click(screen.getByRole('button', { name: '全屏查看' }));
    expect(screen.getByRole('dialog', { name: '变更集审核流' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '关闭放大预览' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Inspect MCP gateway step 2 payload
    fireEvent.click(screen.getByRole('button', { name: /生成哈希绑定差异预览/ }));
    expect(screen.getByText('knowledge_prepare')).toBeInTheDocument();
  });
});
