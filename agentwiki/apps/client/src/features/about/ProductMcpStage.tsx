import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Cpu,
  FolderSearch,
  GitCommitHorizontal,
  Lock,
  Search,
  ShieldCheck,
  Terminal,
} from 'lucide-react';

interface McpStageStep {
  num: string;
  tool: string;
  titleZh: string;
  titleEn: string;
  boundaryZh: string;
  boundaryEn: string;
  descZh: string;
  descEn: string;
  payload: string;
  statusZh: string;
  statusEn: string;
}

const MCP_STEPS: McpStageStep[] = [
  {
    num: '01',
    tool: 'local_scan_sources',
    titleZh: '本机只读扫描',
    titleEn: 'Local read-only scan',
    boundaryZh: '零网络外传',
    boundaryEn: 'Zero network upload',
    descZh: '在本机只读检查代码与文档目录，自动过滤 .env、私钥与敏感凭据特征文件，绝不上传原始源码。',
    descEn: 'Inspects local repositories and folders read-only on your machine, skipping .env and credential files with zero raw upload.',
    payload: `{
  "tool": "local_scan_sources",
  "scope": "./docs, ./architecture",
  "network_calls": 0,
  "ignored_secrets": [".env.local", "id_ed25519"],
  "candidates": 14
}`,
    statusZh: '本地进程隔离 · 未触达网络',
    statusEn: 'In-process local scan · 0 bytes sent',
  },
  {
    num: '02',
    tool: 'knowledge_prepare',
    titleZh: '生成哈希绑定差异预览',
    titleEn: 'Hash-bound diff preview',
    boundaryZh: '等待当前对话确认',
    boundaryEn: 'Awaits user approval',
    descZh: '将整理后的结构化变更汇总为精确清单（新增 / 更新 / 删除 / 字节数），绑定预览哈希等待人类明确确认。',
    descEn: 'Builds a deterministic summary (added / updated / deleted / bytes) bound to a content hash awaiting explicit approval.',
    payload: `{
  "tool": "knowledge_prepare",
  "target_space": "core-engineering",
  "preview_hash": "sha256:9f4a...c21e",
  "diff": { "added": 2, "updated": 3, "deleted": 0 },
  "requires_confirmation": true
}`,
    statusZh: '预览已冻结 · 仅上传确认后的精确内容',
    statusEn: 'Preview frozen · exact hash enforced',
  },
  {
    num: '03',
    tool: 'knowledge_confirm_and_sync',
    titleZh: '受控提交至空间变更集',
    titleEn: 'Audited ChangeSet sync',
    boundaryZh: '空间角色与策略校验',
    boundaryEn: 'Space role & policy check',
    descZh: '经当前对话明确同意后向服务端提交，按目标空间策略自动发布或进入人工审核队列，完整留存版本历史。',
    descEn: 'Uploads only the confirmed preview into an auditable ChangeSet governed by Space review rules and version snapshots.',
    payload: `{
  "tool": "knowledge_confirm_and_sync",
  "preview_hash": "sha256:9f4a...c21e",
  "agent_role": "Editor",
  "space_policy": "always_review",
  "changeset": "#47 (pending_review)"
}`,
    statusZh: '已进入审核队列 · 全程记录 MCP 活动日志',
    statusEn: 'Queued for review · logged in audit trail',
  },
  {
    num: '04',
    tool: 'wiki_search · wiki_get_page',
    titleZh: '跨会话按权限精准召回',
    titleEn: 'Scoped cross-session recall',
    boundaryZh: '严格空间隔离',
    boundaryEn: 'Strict Space isolation',
    descZh: '任意新会话中的 Codex、Claude Code 或 OpenCode 均可检索已授权空间的最新页面、证据边与决策上下文。',
    descEn: 'Any new Codex, Claude Code, or OpenCode session queries authorized Spaces for up-to-date pages and provenance links.',
    payload: `{
  "tool": "wiki_search",
  "query": "MCP gateway Space grant check",
  "granted_spaces": ["core-engineering", "security"],
  "top_match": "gateway-routing.md (v14, score 0.96)"
}`,
    statusZh: '仅返回已授权空间 · 跨会话上下文一致',
    statusEn: 'Scoped to granted Spaces · always current',
  },
];

const STEP_ICONS = [FolderSearch, ShieldCheck, GitCommitHorizontal, Search] as const;

export const ProductMcpStage: React.FC<{ zh: boolean }> = ({ zh }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = MCP_STEPS[activeIndex];

  return (
    <section
      id="governance"
      className="relative scroll-mt-20 overflow-hidden bg-[#0b1320] py-20 text-white sm:py-28"
    >
      {/* Atmospheric celestial grid & Polaris glow */}
      <div aria-hidden="true" className="aw-dark-grid pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-[#155dfc]/22 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 right-0 h-[320px] w-[480px] rounded-full bg-[#4f8bff]/12 blur-[110px]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid items-start gap-12 lg:grid-cols-12 lg:gap-14">
          {/* Left Narrative & Protocol Highlights */}
          <div className="lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#4f8bff]/30 bg-[#155dfc]/15 px-3 py-1 font-mono text-xs font-medium text-[#8eb7ff]">
              <Terminal size={13} />
              <span>stdio MCP · agentwiki</span>
            </div>

            <h2 className="mt-5 text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:leading-[1.15]">
              {zh ? (
                <>
                  单一本地 MCP 网关，
                  <span className="text-[#6da2ff]">严守数据与权限边界</span>
                </>
              ) : (
                <>
                  One local MCP gateway.{' '}
                  <span className="text-[#6da2ff]">Zero blind uploads.</span>
                </>
              )}
            </h2>

            <p className="mt-4 text-sm leading-7 text-[#9fb2c9] sm:text-base">
              {zh
                ? 'Codex、Claude Code、OpenCode 与通用 MCP 客户端只需注册一套本地 stdio 网关，即可统一路由远程知识读写与本地目录同步。所有扫描与差异预览均在你的电脑上完成。'
                : 'Register one local stdio gateway across Codex, Claude Code, OpenCode, or any MCP client to route both remote wiki tools and local sync. Scanning and diff previews stay strictly on your machine.'}
            </p>

            {/* Security Guarantee Pills */}
            <ul className="mt-7 space-y-3 text-sm text-[#c7d6e8]">
              {[
                zh
                  ? '智能体不自动继承用户权限，按空间显式授予 Reader / Editor / Publisher'
                  : 'Explicit per-Space Reader, Editor, or Publisher grants—never inherited automatically',
                zh
                  ? '本地扫描自动跳过密钥特征文件，同步提交绑定不可篡改的内容哈希'
                  : 'Local scan skips credential files; upload requires an exact hash-bound preview match',
                zh
                  ? '支持“无需审核”与“始终审核”双策略，全程记录版本快照与活动审计日志'
                  : 'Per-Space No review or Always review policies backed by immutable snapshots and audit logs',
              ].map((line) => (
                <li key={line} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#155dfc]/25 text-[#6da2ff] ring-1 ring-[#4f8bff]/30">
                    <Check size={12} />
                  </span>
                  <span className="leading-6">{line}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/guide/agent-onboard"
                className="inline-flex items-center gap-2 rounded-xl bg-[#155dfc] px-5 py-2.5 text-sm font-medium text-white shadow-[0_10px_30px_-8px_rgba(21,93,252,0.75)] transition hover:bg-[#2a6dff]"
              >
                {zh ? '获取自助接入提示词' : 'Get onboarding prompt'}
                <ArrowRight size={15} />
              </Link>
              <Link
                to="/guide/docs/architecture"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-[#d8e5f5] transition hover:border-white/30 hover:bg-white/[0.08]"
              >
                {zh ? '查看系统架构' : 'System architecture'}
              </Link>
            </div>
          </div>

          {/* Right Interactive 4-Step Pipeline + Live Inspector */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-white/[0.11] bg-[#101a2c]/90 shadow-[0_32px_90px_-24px_rgba(0,0,0,0.65)] backdrop-blur-md">
              {/* Top Console Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.03] px-5 py-3.5">
                <div className="flex items-center gap-2.5 font-mono text-xs text-[#d6e4f7]">
                  <Cpu size={14} className="text-[#6da2ff]" />
                  <span>agentwiki-mcp-gateway</span>
                  <span className="text-white/25">|</span>
                  <span className="text-[#889db8]">Codex · Claude Code · OpenCode</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300 ring-1 ring-emerald-400/25">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {zh ? '本地进程内路由' : 'In-process router'}
                </span>
              </div>

              {/* Interactive Step Selector */}
              <div className="grid grid-cols-2 gap-2 border-b border-white/[0.08] p-4 sm:grid-cols-4">
                {MCP_STEPS.map((step, idx) => {
                  const Icon = STEP_ICONS[idx];
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={step.num}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                        active
                          ? 'border-[#4f8bff]/60 bg-[#155dfc]/20 text-white shadow-[0_0_24px_-6px_rgba(79,139,255,0.45)]'
                          : 'border-white/[0.07] bg-white/[0.02] text-[#9bb0c9] hover:border-white/20 hover:bg-white/[0.05] hover:text-white'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold text-[#6da2ff]">{step.num}</span>
                        <Icon size={14} className={active ? 'text-[#8eb7ff]' : 'text-[#6c819d]'} />
                      </div>
                      <span className="mt-2 line-clamp-1 text-xs font-semibold">
                        {zh ? step.titleZh : step.titleEn}
                      </span>
                      <span className="mt-0.5 line-clamp-1 font-mono text-[10px] text-[#7c94b3]">
                        {zh ? step.boundaryZh : step.boundaryEn}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Step Detail + Payload */}
              <div key={current.num} className="aw-panel-enter p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-lg bg-[#155dfc]/25 px-2.5 py-1 font-mono text-xs font-semibold text-[#8eb7ff] ring-1 ring-[#4f8bff]/30">
                      {current.tool}
                    </span>
                    <span className="text-sm font-semibold text-white">
                      {zh ? current.titleZh : current.titleEn}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#8ea5c4]">
                    <Lock size={12} className="text-[#6da2ff]" />
                    {zh ? current.boundaryZh : current.boundaryEn}
                  </span>
                </div>

                <p className="mt-3 text-sm leading-6 text-[#a8bad0]">
                  {zh ? current.descZh : current.descEn}
                </p>

                <div className="mt-4 overflow-x-auto rounded-xl border border-white/[0.09] bg-[#070d17] p-4">
                  <pre className="font-mono text-xs leading-6 text-[#cfe0f8]">
                    <code>{current.payload}</code>
                  </pre>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#889db8]">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#4f8bff]" />
                    {zh ? current.statusZh : current.statusEn}
                  </span>
                  <Link
                    to="/guide/docs/security"
                    className="font-medium text-[#8eb7ff] transition hover:text-white"
                  >
                    {zh ? '阅读完整安全模型 →' : 'Read security model →'}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
