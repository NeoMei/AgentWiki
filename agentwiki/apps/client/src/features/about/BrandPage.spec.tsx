import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App, { createAppMemoryRouter } from '../../App';

vi.mock('../../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock('../../context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({ token: null, user: null, login: vi.fn(), logoutFailed: false }),
}));

const publicDir = resolve(__dirname, '../../../public');

const installDataRouterRequestShim = () => {
  class RouterTestRequest {
    readonly url: string;
    readonly signal: AbortSignal | null;
    readonly method: string;

    constructor(input: string | URL | Request, init?: RequestInit) {
      this.url = typeof input === 'string' || input instanceof URL ? input.toString() : input.url;
      this.signal = init?.signal ?? null;
      this.method = init?.method ?? 'GET';
    }
  }
  vi.stubGlobal('Request', RouterTestRequest as unknown as typeof Request);
};

describe('BrandPage and brand routes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
    installDataRouterRequestShim();
  });

  it('renders the Chinese brand guide at /brand/ and verifies every downloadable asset exists in public/brand', async () => {
    localStorage.setItem('agentwiki.language.v1', 'zh-CN');
    const router = createAppMemoryRouter('/brand/');
    render(<App router={router} />);

    expect(
      await screen.findByRole('heading', { name: /天枢的标志：\s*四向同心盘长结/ }),
    ).toBeInTheDocument();
    expect(document.title).toContain('天枢 AgentWiki 品牌与标志');
    expect(screen.getByText('1. 四极同构枢轴')).toBeInTheDocument();
    expect(screen.getByText('2. 等宽同心绶带')).toBeInTheDocument();
    expect(screen.getByText('3. 7 单位穿插负空间')).toBeInTheDocument();

    for (const px of [16, 24, 32, 48, 64, 128]) {
      expect(screen.getByAltText(`${px}px 天枢标志`)).toBeInTheDocument();
    }

    const downloadLinks = screen
      .getAllByRole('link')
      .filter((el) => el.hasAttribute('download'));
    expect(downloadLinks.length).toBeGreaterThanOrEqual(12);

    for (const link of downloadLinks) {
      const href = link.getAttribute('href');
      expect(href).toMatch(/^\/brand\/.+\.(svg|png)$/u);
      const diskPath = resolve(publicDir, href!.slice(1));
      expect(existsSync(diskPath), `Missing brand asset on disk: ${diskPath}`).toBe(true);
    }

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByRole('button', { name: /天枢主蓝 Tianshu Blue/ }));
    expect(screen.getByText('已复制 #155DFC')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('#155DFC');
  });

  it('switches to English automatically at /en/brand/ and navigates cleanly back to /brand when toggled to Chinese', async () => {
    localStorage.setItem('agentwiki.language.v1', 'zh-CN');
    const router = createAppMemoryRouter('/en/brand/');
    render(<App router={router} />);

    expect(
      await screen.findByRole('heading', { name: /The AgentWiki Mark:/ }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(document.title).toContain('AgentWiki Brand & Mark');
    });
    expect(screen.getByText('1. Four Cardinal Loops')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/brand');
    });
    expect(
      await screen.findByRole('heading', { name: /天枢的标志：\s*四向同心盘长结/ }),
    ).toBeInTheDocument();
  });

  it('exposes the Brand & Mark link in the ProductPage footer', async () => {
    localStorage.setItem('agentwiki.language.v1', 'zh-CN');
    const router = createAppMemoryRouter('/');
    render(<App router={router} />);

    const footerLink = await screen.findByRole('link', { name: '品牌与标志' });
    expect(footerLink).toHaveAttribute('href', '/brand');
  });
});
