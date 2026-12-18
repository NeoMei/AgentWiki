import React, { useEffect, useState } from 'react';
import {
  FileText,
  GitPullRequest,
  Maximize2,
  Network,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';

type ShowcaseViewId = 'workspace' | 'graph' | 'search' | 'review' | 'members';

interface ShowcaseView {
  id: ShowcaseViewId;
  route: string;
  labelZh: string;
  labelEn: string;
  subZh: string;
  subEn: string;
  captionZh: string;
  captionEn: string;
  altZh: string;
  altEn: string;
  srcZh: string;
  srcEn: string;
  icon: React.ReactNode;
}

const SHOWCASE_VIEWS: ShowcaseView[] = [
  {
    id: 'workspace',
    route: '/pages/gateway-routing',
    labelZh: '文档空间与溯源',
    labelEn: 'Workspace & Provenance',
    subZh: '目录树 · Markdown · 来源与变更',
    subEn: 'Tree · Markdown · Source & changes',
    captionZh: '真实工作台界面：左侧空间目录树、中间 Markdown 正文与表格渲染，右侧「来源与变更」面板完整呈现创建 Agent、同步任务、审批人与发布时间。',
    captionEn: 'Real workspace view: Space directory tree on the left, rendered Markdown & tables in the center, and the Source & changes panel showing Agent attribution and approval trail.',
    altZh: '天枢 AgentWiki 真实工作台页面：空间目录树、Markdown 文档与右侧来源与变更面板',
    altEn: 'AgentWiki real workspace view showing Space directory, Markdown document, and Source and changes panel',
    srcZh: '/screenshots/product/workspace-zh.png',
    srcEn: '/screenshots/product/workspace-en.png',
    icon: <FileText size={16} />,
  },
  {
    id: 'graph',
    route: '/spaces/core-engineering/graph',
    labelZh: '空间知识图谱',
    labelEn: 'Knowledge Graph',
    subZh: '按目录分组 · 关系类型筛选',
    subEn: 'Folder-grouped · Relation filters',
    captionZh: '真实关系网络界面：按空间目录自动分组展示页面拓扑连接，支持按关系类型与连通状态筛选，并查看图谱概览与关联路径。',
    captionEn: 'Real Knowledge Graph view: folder-grouped page topology with relation-type filters, zoom controls, and Space overview.',
    altZh: '天枢 AgentWiki 真实知识图谱界面：按空间目录分组展示文档拓扑与关系概览',
    altEn: 'AgentWiki real Knowledge Graph view showing folder-grouped topology and Space overview',
    srcZh: '/screenshots/product/graph-zh.png',
    srcEn: '/screenshots/product/graph-en.png',
    icon: <Network size={16} />,
  },
  {
    id: 'search',
    route: '/search',
    labelZh: '权限内混合检索',
    labelEn: 'Scoped Hybrid Search',
    subZh: '语义相关性 + 文字精确匹配',
    subEn: 'Semantic recall + keyword match',
    captionZh: '真实全局搜索界面：输入自然语言问题即可混合召回语义相关与文字匹配页面，每条结果标明所属空间与路径，严格限定在当前授权范围内。',
    captionEn: 'Real Search view: natural-language queries combine semantic similarity and keyword matching strictly within authorized Spaces.',
    altZh: '天枢 AgentWiki 真实混合检索界面：语义相关性评分与所属空间路径展示',
    altEn: 'AgentWiki real Search view with semantic relevance scores and Space paths',
    srcZh: '/screenshots/product/search-zh.png',
    srcEn: '/screenshots/product/search-en.png',
    icon: <Search size={16} />,
  },
  {
    id: 'review',
    route: '/review',
    labelZh: '变更集审核流',
    labelEn: 'ChangeSet Review',
    subZh: '逐行 Diff 比对 · 人工审批',
    subEn: 'Line-by-line diff · Human approval',
    captionZh: '真实审核界面：智能体提交的候选变更按空间与状态集中呈现，展开后可逐行比对新增与删除内容，并查看来源证据与基准版本一致性。',
    captionEn: 'Real Review view: inspect pending Agent ChangeSets with line-by-line Markdown diffs, base-revision checks, and human approval controls.',
    altZh: '天枢 AgentWiki 真实变更集审核界面：待审核提案与逐行 Markdown 差异比对',
    altEn: 'AgentWiki real ChangeSet Review view showing pending proposal and line-by-line Markdown diff',
    srcZh: '/screenshots/product/review-zh.png',
    srcEn: '/screenshots/product/review-en.png',
    icon: <GitPullRequest size={16} />,
  },
  {
    id: 'members',
    route: '/spaces/core-engineering/members',
    labelZh: '成员与 Agent 权限',
    labelEn: 'Space Roles & Agents',
    subZh: '显式角色授权 · 人机权限分离',
    subEn: 'Explicit per-Space role grants',
    captionZh: '真实空间成员界面：分别管理人类成员角色与 Agent 访问角色（读者 / 编辑者 / 发布者），Agent 无法人工审批或管理成员。',
    captionEn: 'Real Space Members view: separate governance for human members and Agent roles (Reader / Editor / Publisher) with humans retaining approval control.',
    altZh: '天枢 AgentWiki 真实空间成员与智能体角色权限管理界面',
    altEn: 'AgentWiki real Space Members view managing human and Agent access roles',
    srcZh: '/screenshots/product/members-zh.png',
    srcEn: '/screenshots/product/members-en.png',
    icon: <Users size={16} />,
  },
];

export const ProductWorkbenchDemo: React.FC<{ zh: boolean }> = ({ zh }) => {
  const [activeId, setActiveId] = useState<ShowcaseViewId>('workspace');
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const current = SHOWCASE_VIEWS.find((v) => v.id === activeId) ?? SHOWCASE_VIEWS[0];
  const imgSrc = zh ? current.srcZh : current.srcEn;
  const imgAlt = zh ? current.altZh : current.altEn;

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  return (
    <section id="workbench" className="relative scroll-mt-20 py-16 sm:py-22">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Section Header */}
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#155dfc]/15 bg-[#eaf1ff]/80 px-3 py-1 text-xs font-medium text-[#155dfc]">
            <Sparkles size={12} />
            {zh ? '真实界面实拍' : 'REAL PRODUCT INTERFACE'}
          </span>
          <h2 className="mt-4 text-balance text-3xl font-semibold tracking-tight text-[#0f1c2e] sm:text-4xl lg:leading-[1.16]">
            {zh
              ? '同一座知识工作台，人机各司其职、步步留痕'
              : 'One unified workbench where humans and Agents stay in sync'}
          </h2>
          <p className="mt-4 text-base leading-7 text-[#4c5d70] sm:text-[17px]">
            {zh
              ? '下方全部为天枢（AgentWiki）真实产品界面截图，点击切换不同模块，或放大查看完整细节。'
              : 'Explore genuine screenshots captured directly from the AgentWiki application across documents, graph, search, review, and permissions.'}
          </p>
        </div>

        {/* 5-View Real Product Tab Switcher */}
        <div
          role="tablist"
          aria-label={zh ? '真实产品界面切换' : 'Real product interface views'}
          className="mx-auto mt-10 grid max-w-5xl grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
        >
          {SHOWCASE_VIEWS.map((view) => {
            const active = view.id === activeId;
            return (
              <button
                key={view.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveId(view.id)}
                className={`group flex flex-col items-start rounded-xl border p-3.5 text-left transition-all duration-200 ${
                  active
                    ? 'border-[#155dfc]/35 bg-white shadow-[0_10px_30px_-10px_rgba(21,93,252,0.18)] ring-1 ring-[#155dfc]/15'
                    : 'border-[#182635]/[0.08] bg-white/70 hover:border-[#182635]/20 hover:bg-white'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                      active
                        ? 'bg-[#155dfc] text-white'
                        : 'bg-[#eef3fb] text-[#3a506b] group-hover:bg-[#e2ecff] group-hover:text-[#155dfc]'
                    }`}
                  >
                    {view.icon}
                  </span>
                  {active && <span className="h-1.5 w-1.5 rounded-full bg-[#155dfc]" />}
                </div>
                <span className={`mt-2.5 text-sm font-semibold ${active ? 'text-[#0f1c2e]' : 'text-[#2c3e52]'}`}>
                  {zh ? view.labelZh : view.labelEn}
                </span>
                <span className="mt-0.5 line-clamp-1 text-xs text-[#647589]">
                  {zh ? view.subZh : view.subEn}
                </span>
              </button>
            );
          })}
        </div>

        {/* Studio Frame Cradling the Real 2x Retina Application Screenshot */}
        <div className="relative mt-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-4 -top-4 -bottom-4 rounded-[32px] bg-gradient-to-b from-[#155dfc]/[0.08] via-[#4f8bff]/[0.04] to-transparent blur-2xl"
          />

          <div className="relative overflow-hidden rounded-[24px] border border-[#182635]/[0.09] bg-gradient-to-b from-[#f1f5fc] to-[#e9f0fa] p-2.5 shadow-[0_32px_90px_-28px_rgba(12,28,58,0.2)] sm:p-4">
            <div className="overflow-hidden rounded-[16px] border border-[#182635]/[0.1] bg-white shadow-[0_14px_40px_-14px_rgba(12,28,58,0.14)]">
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={zh ? `放大查看：${current.labelZh}` : `Zoom view: ${current.labelEn}`}
                className="group relative block w-full cursor-zoom-in overflow-hidden bg-white text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#155dfc]"
              >
                <img
                  key={imgSrc}
                  src={imgSrc}
                  alt={imgAlt}
                  width={1360}
                  height={820}
                  decoding="async"
                  className="aw-panel-enter block h-auto w-full object-cover"
                />
                <span className="pointer-events-none absolute right-4 bottom-4 inline-flex items-center gap-1.5 rounded-full border border-[#182635]/15 bg-white/92 px-3 py-1.5 text-xs font-medium text-[#0f1c2e] opacity-0 shadow-md backdrop-blur-md transition group-hover:opacity-100">
                  <Maximize2 size={13} className="text-[#155dfc]" />
                  {zh ? '点击放大查看' : 'Click to expand'}
                </span>
              </button>
            </div>

            {/* Honest Real-Route Caption Bar */}
            <div className="mt-3 flex flex-col gap-2 px-1.5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-5 text-[#415367] sm:text-[13px]">
                {zh ? current.captionZh : current.captionEn}
              </p>
              <div className="flex shrink-0 items-center gap-2.5">
                <code className="rounded-md border border-[#d2ddec] bg-white/85 px-2 py-0.5 font-mono text-[11px] text-[#3a506b]">
                  {current.route}
                </code>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#cfdbee] bg-white px-2.5 py-1 text-xs font-medium text-[#155dfc] transition hover:border-[#155dfc]/40 hover:bg-[#f5f9ff]"
                >
                  <Maximize2 size={12} />
                  {zh ? '全屏查看' : 'Inspect'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full-Resolution Screenshot Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zh ? current.labelZh : current.labelEn}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#09111f]/80 p-4 backdrop-blur-sm sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-2xl border border-white/15 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e5ecf5] bg-[#f8fafd] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-semibold text-[#0f1c2e]">
                  {zh ? current.labelZh : current.labelEn}
                </span>
                <code className="rounded bg-[#eaf1ff] px-2 py-0.5 font-mono text-[11px] text-[#155dfc]">
                  {current.route}
                </code>
              </div>
              <button
                type="button"
                aria-label={zh ? '关闭放大预览' : 'Close enlarged preview'}
                onClick={() => setLightboxOpen(false)}
                className="rounded-lg p-1.5 text-[#556679] transition hover:bg-[#eaf0f7] hover:text-[#0f1c2e]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="max-h-[calc(92vh-56px)] overflow-auto bg-white">
              <img src={imgSrc} alt={imgAlt} className="block h-auto w-full" />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
