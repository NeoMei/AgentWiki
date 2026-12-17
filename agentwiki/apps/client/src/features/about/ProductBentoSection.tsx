import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  Code2,
  FolderSync,
  GitCompareArrows,
  Layers,
  Network,
  SearchCheck,
  Shield,
  Users,
} from 'lucide-react';

export const ProductBentoSection: React.FC<{ zh: boolean }> = ({ zh }) => {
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
        ? '先在本地检查新增、更新、删除清单与敏感文件边界，明确同意后再向服务端提交。'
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

  const scenarios = [
    {
      icon: <Code2 size={18} />,
      tag: zh ? '产研与架构团队' : 'Engineering & Architecture',
      title: zh ? '代码库演进与架构决策永不脱节' : 'Keep architecture docs aligned with live codebases',
      desc: zh
        ? '本地 Coding Agent 在写完代码后扫描变更目录，生成差异预览并提交至工程空间，新同事和下一个 Agent 会话立刻读到最新约定。'
        : 'Local coding Agents scan updated repos, preview structured doc updates, and submit ChangeSets so teammates and future sessions share current decisions.',
    },
    {
      icon: <Users size={18} />,
      tag: zh ? '咨询与交付团队' : 'Consulting & Delivery',
      title: zh ? '多项目并行隔离，交付经验随时可查' : 'Isolated project Spaces with auditable institutional memory',
      desc: zh
        ? '按客户与项目划分独立空间并分别配置智能体权限，通过证据链图谱与语义检索快速复用历史方案与评审纪要。'
        : 'Isolate client projects by Space with explicit Agent permissions, recalling past specs and review notes with full source attribution.',
    },
    {
      icon: <BookOpenCheck size={18} />,
      tag: zh ? 'Obsidian 深度用户' : 'Obsidian & Solo Builders',
      title: zh ? '本地 Markdown 笔记直通团队与智能体' : 'Bridge your local Obsidian vault with AI workflows',
      desc: zh
        ? '继续在熟悉的 Obsidian 中写作，经浏览器授权后按空间映射同步，冲突前自动对齐服务端 Revision，兼顾离线写作与云端协作。'
        : 'Write locally in Obsidian and sync mapped folders to Spaces with browser device auth and server Revision conflict protection.',
    },
  ] as const;

  return (
    <>
      {/* Asymmetric Bento Capabilities Grid — Real Product Capabilities & Spec Tags */}
      <section id="capabilities" className="scroll-mt-20 bg-[#f6f9fd] py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#155dfc]">
                {zh ? '核心能力矩阵' : 'CORE CAPABILITIES'}
              </span>
              <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-[#0f1c2e] sm:text-4xl">
                {zh ? '为可审计的人机协作，重塑知识基础设施' : 'Knowledge infrastructure engineered for verifiable collaboration'}
              </h2>
            </div>
            <Link
              to="/guide/docs/features"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#155dfc] transition hover:text-[#0f44c7]"
            >
              {zh ? '查看全部功能说明' : 'Explore all capabilities'}
              <ArrowRight size={15} />
            </Link>
          </div>

          <div className="mt-12 grid gap-5 lg:grid-cols-12">
            {/* Card 1: Markdown & Immutable Snapshots (Span 7) with real workspace crop */}
            <div className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#182635]/[0.08] bg-white p-6 shadow-[0_8px_30px_-14px_rgba(15,28,46,0.08)] transition hover:border-[#155dfc]/25 hover:shadow-[0_18px_42px_-18px_rgba(21,93,252,0.16)] sm:p-7 lg:col-span-7">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#155dfc]">
                    <GitCompareArrows size={20} />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['CommonMark', '[[Wiki Links]]', 'KaTeX', 'Mermaid'].map((chip) => (
                      <span
                        key={chip}
                        className="rounded-md border border-[#dbe5f2] bg-[#f8fbff] px-2 py-0.5 font-mono text-[11px] text-[#32465c]"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>
                <h3 className="mt-4 text-xl font-semibold tracking-tight text-[#0f1c2e]">
                  {zh ? 'Markdown 原生编辑与不可变版本快照' : 'Native Markdown & Immutable Version Snapshots'}
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-6 text-[#506173]">
                  {zh
                    ? '完整支持 CommonMark、GFM 表格、任务清单、[[Wiki 链接]]、KaTeX 公式与 Mermaid 图表。每一次保存都固化为不可变历史快照，支持逐行比对与随时回滚。'
                    : 'Full support for CommonMark, GFM tables, task lists, [[wiki links]], KaTeX math, and Mermaid diagrams. Every save creates an immutable snapshot for diffing and rollback.'}
                </p>
              </div>

              <div className="mt-6 overflow-hidden rounded-xl border border-[#dbe4f0] bg-[#f8fafd]">
                <img
                  src={zh ? '/screenshots/product/workspace-zh.png' : '/screenshots/product/workspace-en.png'}
                  alt={zh ? '天枢 Markdown 文档与来源变更真实界面预览' : 'AgentWiki Markdown workspace real screenshot preview'}
                  width={1360}
                  height={820}
                  loading="lazy"
                  decoding="async"
                  className="block h-44 w-full object-cover object-top"
                />
              </div>
            </div>

            {/* Card 2: Provenance Knowledge Graph (Span 5) with real graph screenshot */}
            <div className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#182635]/[0.08] bg-white p-6 shadow-[0_8px_30px_-14px_rgba(15,28,46,0.08)] transition hover:border-[#155dfc]/25 hover:shadow-[0_18px_42px_-18px_rgba(21,93,252,0.16)] sm:p-7 lg:col-span-5">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#155dfc]">
                  <Network size={20} />
                </div>
                <h3 className="mt-4 text-xl font-semibold tracking-tight text-[#0f1c2e]">
                  {zh ? '带证据链的知识图谱' : 'Provenance Knowledge Graph'}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#506173]">
                  {zh
                    ? '不只画节点连线——每条语义关联都附带来源页面、原文依据摘录与置信度，并按空间目录结构分组呈现。'
                    : 'More than links—every typed edge records the source page, supporting excerpt, and confidence score grouped by Space.'}
                </p>
              </div>

              <div className="mt-6 overflow-hidden rounded-xl border border-[#dbe4f0] bg-[#f8fafd]">
                <img
                  src={zh ? '/screenshots/product/graph-zh.png' : '/screenshots/product/graph-en.png'}
                  alt={zh ? '天枢空间知识图谱真实界面预览' : 'AgentWiki Knowledge Graph real screenshot preview'}
                  width={1360}
                  height={820}
                  loading="lazy"
                  decoding="async"
                  className="block h-44 w-full object-cover object-center"
                />
              </div>
            </div>

            {/* Card 3: Permission-Scoped Hybrid Search (Span 4) */}
            <div className="group flex flex-col justify-between rounded-2xl border border-[#182635]/[0.08] bg-white p-6 shadow-[0_8px_30px_-14px_rgba(15,28,46,0.08)] transition hover:border-[#155dfc]/25 hover:shadow-[0_18px_42px_-18px_rgba(21,93,252,0.16)] sm:p-7 lg:col-span-4">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#155dfc]">
                  <SearchCheck size={20} />
                </div>
                <h3 className="mt-4 text-lg font-semibold tracking-tight text-[#0f1c2e]">
                  {zh ? '权限内混合检索' : 'Permission-Scoped Search'}
                </h3>
                <p className="mt-2 text-pretty text-sm leading-6 text-[#506173]">
                  {zh
                    ? '融合向量语义与关键词匹配，自然语言直达跨页面上下文；严格限定在已授权空间范围。'
                    : 'Blends vector recall with keyword precision across pages while strictly respecting granted Space boundaries.'}
                </p>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-[#edf1f7] pt-4 font-mono text-[11px] text-[#4c5d70]">
                <span>wiki_search</span>
                <span className="rounded-md bg-[#eaf1ff] px-2 py-0.5 font-semibold text-[#155dfc]">
                  {zh ? '按空间权限隔离' : 'Space-scoped'}
                </span>
              </div>
            </div>

            {/* Card 4: Local Repo & Obsidian Sync (Span 4) */}
            <div className="group flex flex-col justify-between rounded-2xl border border-[#182635]/[0.08] bg-white p-6 shadow-[0_8px_30px_-14px_rgba(15,28,46,0.08)] transition hover:border-[#155dfc]/25 hover:shadow-[0_18px_42px_-18px_rgba(21,93,252,0.16)] sm:p-7 lg:col-span-4">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#155dfc]">
                  <FolderSync size={20} />
                </div>
                <h3 className="mt-4 text-lg font-semibold tracking-tight text-[#0f1c2e]">
                  {zh ? '本地仓库与 Obsidian 同步' : 'Local Repo & Obsidian Sync'}
                </h3>
                <p className="mt-2 text-pretty text-sm leading-6 text-[#506173]">
                  {zh
                    ? '本地代码库与资料先扫描预览再确认上传；Obsidian 插件按空间映射本地目录，冲突前先对齐服务端权威 Revision。'
                    : 'Scan and preview local repos before confirmed upload; map Obsidian vaults directly to Spaces with Revision conflict checks.'}
                </p>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-[#edf1f7] pt-4 text-xs">
                <span className="font-mono text-[11px] text-[#4c5d70]">Obsidian Plugin · CLI</span>
                <Link to="/guide/obsidian" className="font-medium text-[#155dfc] hover:underline">
                  {zh ? 'Obsidian 同步指南 →' : 'Obsidian guide →'}
                </Link>
              </div>
            </div>

            {/* Card 5: Space Roles & ChangeSet Governance (Span 4) */}
            <div className="group flex flex-col justify-between rounded-2xl border border-[#182635]/[0.08] bg-white p-6 shadow-[0_8px_30px_-14px_rgba(15,28,46,0.08)] transition hover:border-[#155dfc]/25 hover:shadow-[0_18px_42px_-18px_rgba(21,93,252,0.16)] sm:p-7 lg:col-span-4">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#155dfc]">
                  <Shield size={20} />
                </div>
                <h3 className="mt-4 text-lg font-semibold tracking-tight text-[#0f1c2e]">
                  {zh ? '空间角色与变更集审核' : 'Space Roles & Review Flow'}
                </h3>
                <p className="mt-2 text-pretty text-sm leading-6 text-[#506173]">
                  {zh
                    ? '按空间显式授予 Reader、Editor 或 Publisher 角色，自由切换“无需审核”或“始终审核”，全程留存活动审计日志。'
                    : 'Grant explicit Reader, Editor, or Publisher access per Space with No review or Always review ChangeSets and audit trails.'}
                </p>
              </div>
              <div className="mt-5 flex flex-wrap gap-1.5 border-t border-[#edf1f7] pt-4">
                {['Reader', 'Editor', 'Publisher', zh ? '始终审核' : 'Always review'].map((role) => (
                  <span
                    key={role}
                    className="rounded-md border border-[#dbe5f2] bg-[#f8fbff] px-2 py-0.5 font-mono text-[11px] text-[#32465c]"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Scenarios + Connected 4-Step Workflow */}
      <section className="border-t border-[#182635]/[0.07] bg-white py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#155dfc]">
              <Layers size={13} />
              {zh ? '适用场景' : 'BUILT FOR REAL WORKFLOWS'}
            </span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-[#0f1c2e] sm:text-4xl">
              {zh ? '无论个人研发还是多项目团队，开箱即用' : 'Designed for solo builders and multi-project teams alike'}
            </h2>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-3">
            {scenarios.map((item) => (
              <div
                key={item.tag}
                className="flex flex-col justify-between rounded-2xl border border-[#182635]/[0.08] bg-[#fafcff] p-6 transition hover:border-[#155dfc]/30 hover:bg-white hover:shadow-[0_14px_36px_-18px_rgba(21,93,252,0.16)]"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#155dfc] shadow-2xs ring-1 ring-[#182635]/[0.07]">
                      {item.icon}
                    </span>
                    <span className="rounded-full bg-[#eaf1ff] px-2.5 py-0.5 text-[11px] font-medium text-[#155dfc]">
                      {item.tag}
                    </span>
                  </div>
                  <h3 className="mt-4 text-lg font-semibold tracking-tight text-[#0f1c2e]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#506173]">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Connected 4-Step Operational Rail */}
          <div className="mt-20 border-t border-[#182635]/[0.08] pt-16">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#155dfc]">
                  {zh ? '四步上手闭环' : 'FOUR-STEP WORKFLOW'}
                </span>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0f1c2e] sm:text-3xl">
                  {zh ? '从建立空间到日常同步，只需几分钟' : 'From Space setup to daily Agent sync in minutes'}
                </h2>
              </div>
              <Link
                to="/guide"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#155dfc] transition hover:text-[#0f44c7]"
              >
                {zh ? '查看完整图文指南' : 'Open step-by-step guide'}
                <ArrowRight size={15} />
              </Link>
            </div>

            <div className="relative mt-10">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-5 right-12 left-12 hidden h-px bg-gradient-to-r from-[#155dfc]/20 via-[#155dfc]/45 to-[#155dfc]/20 lg:block"
              />
              <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {workflow.map((step) => (
                  <li key={step.num} className="relative flex flex-col">
                    <div className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full border border-[#155dfc]/30 bg-white font-mono text-xs font-bold text-[#155dfc] shadow-xs">
                      {step.num}
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-[#0f1c2e]">{step.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-[#506173]">{step.desc}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
