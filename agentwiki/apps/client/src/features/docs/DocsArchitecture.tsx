import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const DocsArchitecture: React.FC = () => {
  const { language } = useLanguage();
  const zh = language === 'zh-CN';

  const planes = [
    {
      prefix: 'wiki_*',
      meta: zh ? '执行：服务端 · 网络：必须 · 审计：服务端日志' : 'Execution: server · Network: required · Audit: server log',
      desc: zh
        ? '远程 AgentWiki 工具。调用服务端 REST API，操作共享知识库。包括：页面增删改查、知识图谱关系管理、语义搜索、审核流操作、记忆读写。Bearer Token 只标识 Agent 身份；每次调用按 spaceId 实时读取对应的 Space 授权角色。新增空间授权无需重新接入。'
        : 'Remote AgentWiki tools. Call the server REST API to operate on the shared knowledge base: page CRUD, knowledge-graph relations, semantic search, review-flow operations, and memory read/write. The Bearer Token identifies only the Agent; each call uses spaceId to check its current Space grant. New Space grants do not require reconnecting.',
    },
    {
      prefix: 'local_*',
      meta: zh ? '执行：本机 · 网络：无 · 审计：本地日志' : 'Execution: local · Network: none · Audit: local log',
      desc: zh
        ? '本地工具。在用户机器上执行，扫描源代码目录、读取文件工件。从不向服务端上传原始代码、二进制文件或凭据。扫描结果在本地整理成知识束，只在用户确认后才通过 knowledge_* 上传。'
        : 'Local tools. Execute on the user machine to scan source directories and read file artifacts. Never uploads raw code, binaries, or credentials to the server. Scan results are organized locally into a knowledge bundle and uploaded only via knowledge_* after user confirmation.',
    },
    {
      prefix: 'knowledge_*',
      meta: zh ? '执行：本机 + 服务端 · 网络：按需 · 审计：双向记录' : 'Execution: local + server · Network: on demand · Audit: full',
      desc: zh
        ? '组合工作流工具。把 local_* 的本地能力和 wiki_* 的远程能力编排成确定性的同步流程，包含 knowledge_prepare（本地扫描与预览）、knowledge_confirm_and_sync（确认后上传）和 knowledge_pull（拉取服务端最新 Revision）。'
        : 'Composite workflow tools orchestrating local_* and wiki_* into deterministic sync flows: knowledge_prepare (local scan + preview), knowledge_confirm_and_sync (confirm + upload), and knowledge_pull (fetch latest server Revision).',
    },
  ] as const;

  const components = [
    [
      'NestJS API',
      zh
        ? '主服务进程，处理所有 wiki_* 工具的 HTTP 请求。提供页面、图谱、搜索、审核、记忆、Agent 管理和 onboarding 的 REST API。'
        : 'Main service process handling all wiki_* HTTP requests across pages, graph, search, review, memory, Agent management, and onboarding.',
    ],
    [
      'Worker',
      zh
        ? '后台工作进程，从队列消费摄取任务，负责代码解析、向量嵌入生成和搜索索引更新，与 API 独立伸缩。'
        : 'Background worker consuming ingestion queues for parsing, vector embedding generation, and search indexing.',
    ],
    [
      'PostgreSQL',
      zh
        ? '权威数据存储。所有页面版本、图谱关系、证据链、审核记录和审计日志都持久化于此。服务端 Revision 为权威版本，本地工作区向其对齐。'
        : 'Authoritative data store persisting page versions, graph relations, evidence chains, review records, and audit logs.',
    ],
    [
      'Redis',
      zh
        ? '用于会话管理、任务队列、速率限制和短期一次性安装码，不持久化业务文档数据。'
        : 'Handles session state, task queues, rate limiting, and short-lived installation codes without persisting document data.',
    ],
  ] as const;

  return (
    <article className="min-w-0 max-w-3xl text-[#182635]">
      <header className="border-b border-[#dbe3ed] pb-8">
        <p className="font-mono text-xs font-semibold tracking-wide text-[#1b56e8]">
          {zh ? 'DOCUMENTATION · 系统架构' : 'DOCUMENTATION · ARCHITECTURE'}
        </p>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[#182635] sm:text-3xl">
          {zh ? '系统架构' : 'System Architecture'}
        </h1>
        <p className="mt-3 text-[15px] leading-7 text-[#4a5a6b]">
          {zh
            ? 'MCP 网关路由、本地与远程执行平面以及服务端组件分工。'
            : 'MCP gateway routing, local vs remote execution planes, and server component boundaries.'}
        </p>
      </header>

      <section className="pt-8 pb-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? '核心设计：单一网关' : 'Core Design: Single Gateway'}
        </h2>
        <p className="mt-3 text-sm leading-7 text-[#4a5a6b] sm:text-[15px]">
          {zh
            ? 'Agent 不直接连接 AgentWiki 服务端，而是通过一个本地运行的 MCP 网关（名为 agentwiki）接入。网关在 Agent 进程内运行，作为唯一的工具入口，自动把 Agent 的工具调用路由到正确的执行平面。'
            : 'Agents do not connect directly to the AgentWiki server. Instead, they go through a locally running MCP gateway named agentwiki, which acts as the sole tool entry point and routes calls to the appropriate execution plane.'}
        </p>
        <p className="mt-3 text-sm leading-7 text-[#4a5a6b] sm:text-[15px]">
          {zh
            ? '这样设计有三个直接收益：Agent 无需在多个 MCP 服务之间做选择；本地代码不会因误调远程服务而外泄；权限与审核逻辑集中在网关与服务端，不在各客户端重复分散实现。'
            : 'This yields three practical guarantees: the Agent never has to pick between multiple MCP servers; local source files cannot leak through an unintended server call; and permission and review checks stay centralized.'}
        </p>
      </section>

      <section className="border-t border-[#dbe3ed] pt-10 pb-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? '三类工具平面' : 'Three Tool Planes'}
        </h2>
        <p className="mt-2 text-sm leading-6 text-[#5a6978]">
          {zh ? '网关按工具名前缀将调用分发到三类执行平面：' : 'The gateway dispatches calls across three planes by tool prefix:'}
        </p>

        <div className="mt-5 divide-y divide-[#dbe3ed] overflow-hidden rounded-2xl border border-[#dbe3ed] bg-white">
          {planes.map((plane) => (
            <div key={plane.prefix} className="p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <code className="rounded bg-[#eaf1ff] px-2 py-0.5 font-mono text-xs font-semibold text-[#174cd6]">
                  {plane.prefix}
                </code>
                <span className="font-mono text-[11px] text-[#627284]">{plane.meta}</span>
              </div>
              <p className="mt-2.5 text-sm leading-6 text-[#4a5a6b]">{plane.desc}</p>
            </div>
          ))}
        </div>

        <p className="mt-5 rounded-xl bg-[#ecf1f7] px-4 py-3.5 text-[13px] leading-6 text-[#3d4d5e]">
          <strong className="font-semibold text-[#182635]">{zh ? '安全边界：' : 'Security boundary: '}</strong>
          {zh
            ? '服务端从不直接读取用户的本地路径，也不接收原始代码仓库。含凭据特征的敏感文件在本地预览阶段即被排除；账号密码和登录态不会进入 Agent 对话。'
            : 'The server never reads local filesystem paths or receives raw source repositories. Credential-like files are excluded during local preview, and account passwords never enter Agent conversations.'}
        </p>
      </section>

      <section className="border-t border-[#dbe3ed] pt-10 pb-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? '服务端组件' : 'Server Components'}
        </h2>
        <div className="mt-5 grid gap-px overflow-hidden rounded-2xl border border-[#dbe3ed] bg-[#dbe3ed] sm:grid-cols-2">
          {components.map(([name, desc]) => (
            <div key={name} className="bg-white p-5">
              <h3 className="font-mono text-sm font-semibold text-[#174cd6]">{name}</h3>
              <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="flex items-center justify-between border-t border-[#dbe3ed] pt-8 text-sm">
        <Link to="/guide/docs" className="text-[#5a6978] hover:text-[#182635]">
          &larr; {zh ? '项目解读' : 'Overview'}
        </Link>
        <Link to="/guide/docs/features" className="inline-flex items-center gap-1 font-medium text-[#174cd6] hover:text-[#123ba8]">
          {zh ? '功能详解' : 'Features'} <ArrowRight size={14} />
        </Link>
      </footer>
    </article>
  );
};
