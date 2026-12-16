import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../context/LanguageContext';
import { Navbar } from './Navbar';
import { REVIEW_CHANGED_EVENT } from '../features/review/review-events';

const apiMock = vi.hoisted(() => ({ get: vi.fn() }));
const auth = vi.hoisted(() => ({
  user: { email: 'user@example.com', mustChangePassword: false, avatarUrl: null as string | null },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ token: 'token', user: auth.user, logout: vi.fn() }),
}));

vi.mock('../api/client', () => ({
  default: apiMock,
}));

describe('Navbar global destinations', () => {
  beforeEach(() => {
    localStorage.setItem('agentwiki.language.v1', 'zh-CN');
    auth.user.mustChangePassword = false;
    auth.user.avatarUrl = null;
    apiMock.get.mockResolvedValue({ data: { pending: 0 } });
  });

  it('shows top-level routes and removes their menu duplicates', () => {
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Navbar />
        </MemoryRouter>
      </LanguageProvider>,
    );

    expect(screen.getByRole('link', { name: '天枢' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '首页' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '工作台' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '智能体' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '审核' })).toBeInTheDocument();
    expect(screen.getByText('US')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '个人菜单' }));
    expect(screen.getByRole('link', { name: '个人资料与访问令牌' })).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: '使用指南' })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: '连接 Obsidian' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '关于' })).not.toBeInTheDocument();
  });

  it('renders custom user avatar in the top navbar when avatarUrl is present', () => {
    auth.user.avatarUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Navbar />
        </MemoryRouter>
      </LanguageProvider>,
    );

    const img = screen.getByRole('img', { name: 'user@example.com' });
    expect(img).toHaveAttribute('src', auth.user.avatarUrl);
  });

  it('refreshes the pending badge on focus, custom event, and polling', async () => {
    vi.useFakeTimers();
    apiMock.get
      .mockResolvedValueOnce({ data: { pending: 0 } })
      .mockResolvedValueOnce({ data: { pending: 2 } })
      .mockResolvedValueOnce({ data: { pending: 3 } })
      .mockResolvedValueOnce({ data: { pending: 4 } });
    render(<LanguageProvider><MemoryRouter initialEntries={['/dashboard']}><Navbar /></MemoryRouter></LanguageProvider>);
    await act(async () => Promise.resolve());
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(screen.getByText('2')).toBeInTheDocument();
    await act(async () => window.dispatchEvent(new Event(REVIEW_CHANGED_EVENT)));
    expect(screen.getByText('3')).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledTimes(4);
    vi.useRealTimers();
  });

  it('does not let an older count response overwrite a newer refresh', async () => {
    let resolveInitial!: (value: any) => void;
    apiMock.get
      .mockImplementationOnce(() => new Promise((resolve) => { resolveInitial = resolve; }))
      .mockResolvedValueOnce({ data: { pending: 2 } });
    render(<LanguageProvider><MemoryRouter initialEntries={['/dashboard']}><Navbar /></MemoryRouter></LanguageProvider>);

    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(screen.getByText('2')).toBeInTheDocument();
    await act(async () => resolveInitial({ data: { pending: 0 } }));

    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('skips background review refreshes and refreshes when visible again', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      render(<LanguageProvider><MemoryRouter><Navbar /></MemoryRouter></LanguageProvider>);
      await act(async () => vi.advanceTimersByTimeAsync(30_000));
      expect(apiMock.get).not.toHaveBeenCalled();

      visibility.mockReturnValue('visible');
      await act(async () => document.dispatchEvent(new Event('visibilitychange')));
      expect(apiMock.get).toHaveBeenCalledTimes(1);
      await act(async () => vi.advanceTimersByTimeAsync(5_000));
      expect(apiMock.get).toHaveBeenCalledTimes(1);
    } finally {
      visibility.mockRestore();
      vi.useRealTimers();
    }
  });
});

 it('does not poll during forced password change and resumes after completion', async () => {
    vi.useFakeTimers();
    auth.user.mustChangePassword = true;
    const view = render(<LanguageProvider><MemoryRouter initialEntries={['/change-password']}><Navbar /></MemoryRouter></LanguageProvider>);
    await act(async () => { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event(REVIEW_CHANGED_EVENT)); await vi.advanceTimersByTimeAsync(10000); });
    expect(apiMock.get).not.toHaveBeenCalled();
    auth.user.mustChangePassword = false;
    view.rerender(<LanguageProvider><MemoryRouter initialEntries={['/change-password']}><Navbar /></MemoryRouter></LanguageProvider>);
    await act(async () => Promise.resolve());
    expect(apiMock.get).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(apiMock.get).toHaveBeenCalledTimes(2);
    view.unmount();
    vi.useRealTimers();
 });
