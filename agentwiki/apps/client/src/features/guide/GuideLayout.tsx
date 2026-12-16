import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BookOpen, Compass, Gem, GitBranch, Layers, Menu, Rocket, Server, Shield, X,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { BrandMark } from '../../components/BrandMark';
import { GlobalNavigation } from '../../components/GlobalNavigation';

export interface GuideEntry {
  to: string;
  icon: React.ElementType;
  titleZh: string;
  titleEn: string;
  descZh?: string;
  descEn?: string;
}

export interface GuideGroup {
  labelZh: string;
  labelEn: string;
  items: GuideEntry[];
}

export const guideGroups: GuideGroup[] = [
  {
    labelZh: '快速上手',
    labelEn: 'Getting Started',
    items: [
      {
        to: '/guide',
        icon: Compass,
        titleZh: '快速开始',
        titleEn: 'Quick Start',
      },
      {
        to: '/guide/agent-onboard',
        icon: Rocket,
        titleZh: 'Agent 自助接入',
        titleEn: 'Agent Onboard',
      },
      {
        to: '/guide/obsidian',
        icon: Gem,
        titleZh: '连接 Obsidian',
        titleEn: 'Connect Obsidian',
      },
    ],
  },
  {
    labelZh: '详细文档',
    labelEn: 'Documentation',
    items: [
      {
        to: '/guide/docs',
        icon: BookOpen,
        titleZh: '项目解读',
        titleEn: 'Project Overview',
        descZh: 'AgentWiki 是什么、解决什么问题、整体架构。',
        descEn: 'What AgentWiki is, the problem it solves, and its architecture.',
      },
      {
        to: '/guide/docs/architecture',
        icon: Server,
        titleZh: '系统架构',
        titleEn: 'System Architecture',
        descZh: 'MCP 网关路由、本地与远程执行平面、工具分层。',
        descEn: 'MCP gateway routing, local vs remote execution planes, tool layering.',
      },
      {
        to: '/guide/docs/features',
        icon: Layers,
        titleZh: '功能详解',
        titleEn: 'Features in Depth',
        descZh: '每个功能模块的设计原理、使用方法和最佳实践。',
        descEn: 'Design rationale, usage, and best practices for each feature module.',
      },
      {
        to: '/guide/docs/security',
        icon: Shield,
        titleZh: '安全模型',
        titleEn: 'Security Model',
        descZh: '三层权限交集、审核流、凭据管理与审计。',
        descEn: 'Three-layer permission intersection, review flow, credential management, audit.',
      },
      {
        to: '/guide/docs/sync',
        icon: GitBranch,
        titleZh: '知识同步工作流',
        titleEn: 'Knowledge Sync Workflow',
        descZh: '扫描、预览、同步、拉取的确定性流程与冲突处理。',
        descEn: 'The deterministic scan, preview, sync, pull flow and conflict handling.',
      },
    ],
  },
];

/** Documentation entries reused by the docs index page. */
export const docSections: GuideEntry[] = guideGroups[1].items;

export const GuideLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh-CN';
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#f7f9fc] text-[#182635]">
      {/* Top nav */}
      <nav className="sticky top-0 z-50 border-b border-[#dbe3ed] bg-white/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link to="/" aria-label={t('brand.fullName')} className="flex shrink-0 items-center gap-2">
              <BrandMark size={28} />
              <span className="hidden text-base font-semibold tracking-tight text-[#182635] sm:inline">
                {t('brand.fullName')}
              </span>
            </Link>
            <span className="hidden text-[#c6d2e1] md:inline">/</span>
            <span className="hidden shrink-0 whitespace-nowrap text-sm text-[#5a6978] md:inline">
              {zh ? '使用指南' : 'Usage Guide'}
            </span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <GlobalNavigation density="public" />
            <LanguageSwitcher compact />
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="rounded-lg p-1.5 text-[#5a6978] hover:bg-[#edf2f8] hover:text-[#182635] lg:hidden"
              aria-label={zh ? '切换目录' : 'Toggle contents'}
            >
              {sidebarOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>
      </nav>

      <div className="mx-auto flex max-w-7xl gap-8 px-4 sm:px-6 lg:gap-10">
        {/* Sidebar */}
        <aside
          className={
            (sidebarOpen ? 'block' : 'hidden') +
            ' fixed inset-x-0 bottom-0 top-[57px] z-40 w-full shrink-0 overflow-y-auto border-t border-[#dbe3ed] bg-[#f7f9fc] px-4 py-6 lg:static lg:block lg:w-56 lg:overflow-visible lg:border-r lg:border-t-0 lg:border-[#dbe3ed] lg:bg-transparent lg:px-0 lg:py-10 lg:pr-6'
          }
        >
          <div className="space-y-6 lg:sticky lg:top-20">
            {guideGroups.map((group) => (
              <div key={group.labelEn}>
                <p className="mb-2 px-2.5 text-xs font-medium text-[#6c7c8e]">
                  {zh ? group.labelZh : group.labelEn}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((s) => {
                    const active = pathname === s.to;
                    const Icon = s.icon;
                    return (
                      <Link
                        key={s.to}
                        to={s.to}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setSidebarOpen(false)}
                        className={
                          'group flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-sm transition-colors ' +
                          (active
                            ? 'bg-[#eaf1ff] font-medium text-[#174cd6]'
                            : 'text-[#5a6978] hover:bg-[#edf2f8] hover:text-[#182635]')
                        }
                      >
                        <Icon
                          size={15}
                          className={
                            'shrink-0 transition-colors ' +
                            (active ? 'text-[#1b56e8]' : 'text-[#7c8c9e] group-hover:text-[#3d4d5e]')
                          }
                        />
                        <span>{zh ? s.titleZh : s.titleEn}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Content */}
        <main className="min-w-0 max-w-5xl flex-1 py-8 lg:py-10">{children}</main>
      </div>
    </div>
  );
};
