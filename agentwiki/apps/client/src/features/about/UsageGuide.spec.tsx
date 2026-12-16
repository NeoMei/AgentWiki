import { fireEvent, render, screen, within } from '@testing-library/react';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_SYNC_PACKAGE_URL } from '../../config/localSync';
import { LanguageProvider } from '../../context/LanguageContext';
import { GuideLayout } from '../guide/GuideLayout';
import { GuideScreenshot } from './GuideScreenshot';
import { UsageGuide } from './UsageGuide';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

const renderGuide = () => render(
  <LanguageProvider>
    <MemoryRouter initialEntries={['/guide']}>
      <GuideLayout><UsageGuide /></GuideLayout>
    </MemoryRouter>
  </LanguageProvider>,
);

describe('UsageGuide Agent connection flow', () => {
  beforeEach(() => localStorage.setItem('agentwiki.language.v1', 'zh-CN'));

  it('switches every screenshot with the guide language and ships both sets of images', () => {
    renderGuide();
    const chineseSources = screen.getAllByRole('img').map((image) => image.getAttribute('src'));
    expect(chineseSources).toHaveLength(9);
    fireEvent.click(screen.getByRole('button', { name: '切换语言' }));
    expect(screen.getByRole('heading', { name: 'How to Use AgentWiki' })).toBeVisible();
    const englishSources = screen.getAllByRole('img').map((image) => image.getAttribute('src'));
    expect(englishSources).toHaveLength(chineseSources.length);
    for (const [index, src] of englishSources.entries()) {
      expect(src).not.toBe(chineseSources[index]);
      expect(src).toMatch(/-en\.png$/);
    }
    for (const src of [...chineseSources, ...englishSources]) {
      expect(existsSync(path.resolve(process.cwd(), 'public', src!.slice(1))), src!).toBe(true);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(screen.getAllByRole('img').map((image) => image.getAttribute('src'))).toEqual(chineseSources);
  });

  it('presents a generic Agent flow with OpenCode as the verified example', () => {
    renderGuide();

    expect(screen.getByRole('link', { name: '天枢' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '首页' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: '主导航' })).getByRole('link', { name: '使用指南' }))
      .toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '工作台' })).toHaveAttribute('href', '/?intent=workspace#login');
    expect(screen.getByRole('link', { name: '快速开始' })).toHaveAttribute('href', '/guide');
    expect(screen.getByRole('link', { name: 'Agent 自助接入' })).toHaveAttribute('href', '/guide/agent-onboard');
    expect(screen.getByText(/确认接入计划后.*创建一个智能体/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '已有智能体的接入与授权' })).toBeInTheDocument();
    expect(screen.getByText(/重新接入请打开原智能体/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '连接 Obsidian' })).toHaveAttribute('href', '/guide/obsidian');
    expect(screen.getByRole('link', { name: '项目解读' })).toHaveAttribute('href', '/guide/docs');
    expect(screen.getByRole('heading', { name: '生成统一网关接入指令' })).toBeInTheDocument();
    const gatewayStepHeading = screen.getByRole('heading', { name: '生成统一网关接入指令' });
    expect(gatewayStepHeading.parentElement).toHaveClass('min-w-0');
    expect(screen.getByText(/不会另行创建一套 API Key 授权/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '把接入指令交给本地 Agent' })).toBeInTheDocument();
    expect(screen.getByText(/把整段接入指令作为一条消息交给本地 Agent。AgentWiki 的接入方式不绑定具体产品，Codex、Claude Code、OpenCode/)).toBeInTheDocument();
    expect(screen.getByText(/以下以 OpenCode 为例/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '确认 Agent 接入与页面发布结果' })).toBeInTheDocument();
    expect(screen.getByTestId('gateway-guide-preview')).toHaveTextContent('AgentWiki 统一网关');
    expect(screen.queryByRole('img', { name: '已生成 Key 和接入指令' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'OpenCode 发布页面过程' })).toHaveAttribute('src', '/screenshots/step5-opencode-publish.png');
    expect(screen.getByRole('img', { name: 'OpenCode 接入成功结果' })).toHaveAttribute('src', '/screenshots/step6-opencode-success.png');
    expect(screen.getByRole('img', { name: 'AgentWiki 已发布页面' })).toHaveAttribute('src', '/screenshots/step6-published-page.png');
    expect(screen.getByRole('img', { name: 'AgentWiki MCP 活动记录' })).toHaveAttribute('src', '/screenshots/step6-activity-log.png');
    expect(screen.getByRole('heading', { name: '从本地知识创建 Wiki' })).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: '在 npm 上查看' })
        .some((link) => link.getAttribute('href') === LOCAL_SYNC_PACKAGE_URL),
    ).toBe(true);
    expect(screen.getByText(/安装只建立连接，不会自动扫描或上传/)).toBeInTheDocument();
    expect(screen.getAllByText('Reader').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Editor').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Publisher').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Space 选择“无需审核”时.*具备写入能力的 Agent.*始终审核/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Agent 不能执行人工审批或成员管理/).length).toBeGreaterThan(0);

    const guideText = document.body.textContent || '';
    expect(guideText).not.toMatch(/配置权限范围|权限面板|凭据范围|可用权限范围|根据 scope 自动推导|审核者|完全授权|普通凭据区创建/);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    const toc = screen.getByRole('navigation', { name: '本页目录' });
    expect(within(toc).getByRole('link', { name: '上手流程' })).toHaveAttribute('href', '#workflow');
    expect(within(toc).getByRole('link', { name: '已有智能体接入' })).toHaveAttribute('href', '#existing-agent');
    expect(within(toc).getByRole('link', { name: '本地知识同步' })).toHaveAttribute('href', '#local-sync');
    expect(within(toc).getByRole('link', { name: '权限模型' })).toHaveAttribute('href', '#permissions');
    expect(within(toc).getByRole('link', { name: '工作区能力' })).toHaveAttribute('href', '#capabilities');
  });
});

describe('GuideScreenshot', () => {
  it('renders default crop classes and accepts explicit display options', () => {
    const { rerender } = render(<GuideScreenshot src="/default.png" alt="默认截图" />);

    const image = screen.getByRole('img', { name: '默认截图' });
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image).toHaveClass('object-cover', 'object-center');
    expect(image.parentElement).toHaveClass('h-56', 'sm:h-72');

    rerender(
      <GuideScreenshot
        src="/custom.png"
        alt="自定义截图"
        focus="top"
        fit="contain"
        heightClassName="h-40"
      />,
    );

    const customImage = screen.getByRole('img', { name: '自定义截图' });
    expect(customImage).toHaveAttribute('src', '/custom.png');
    expect(customImage).toHaveClass('object-contain', 'object-top');
    expect(customImage.parentElement).toHaveClass('h-40');
  });
});
