import React from 'react';
import { ExternalLink } from 'lucide-react';
import {
  LOCAL_SYNC_PACKAGE_NAME,
  LOCAL_SYNC_PACKAGE_URL,
  LOCAL_SYNC_VERSION,
} from '../../config/localSync';
import { GuideScreenshot } from './GuideScreenshot';
import { guideScreenshot } from './guideScreenshots';

const commands = [
  ['wiki_*', '远程页面、图谱、来源、审核和记忆操作', 'Remote pages, graph, sources, reviews, and memory'],
  ['local_scan_sources', '仅在本地检查目录，不上传', 'Inspect local directories without uploading'],
  ['local_read_artifacts', '读取有界的本地工件摘要', 'Read bounded local artifact summaries'],
  ['knowledge_prepare', '生成本地知识预览，不上传', 'Create a local knowledge preview without uploading'],
  ['knowledge_confirm_and_sync', '明确确认后同步指定预览', 'Sync the exact preview after explicit confirmation'],
  ['knowledge_pull', '从服务端权威版本刷新本地工作区', 'Refresh the local workspace from the server revision'],
] as const;

interface LocalSyncGuideSectionProps {
  zh: boolean;
}

export const LocalSyncGuideSection: React.FC<LocalSyncGuideSectionProps> = ({ zh }) => (
  <section
    id="local-sync"
    className="scroll-mt-24 border-t border-[#dbe3ed] pt-10"
    aria-labelledby="local-sync-guide-title"
  >
    <header className="max-w-2xl">
      <p className="font-mono text-xs font-semibold text-[#1b56e8]">
        {zh ? '03 / 本地同步' : '03 / LOCAL KNOWLEDGE SYNC'}
      </p>
      <h2 id="local-sync-guide-title" className="mt-1.5 text-xl font-semibold tracking-tight text-[#182635]">
        {zh ? '从本地知识创建 Wiki' : 'Create a Wiki from Local Knowledge'}
      </h2>
      <p className="mt-2 text-sm leading-6 text-[#5a6978]">
        {zh
          ? '通过本地 MCP 网关扫描代码仓库与文档目录，先在本地核对变更预览，经你明确同意后再同步到指定空间。'
          : 'Scan local repositories and document folders through the local MCP gateway, inspect the diff preview locally, and upload only after explicit confirmation.'}
      </p>
    </header>

    {/* Package manifest strip */}
    <div className="mt-5 rounded-xl border border-[#dbe3ed] bg-white p-4 sm:px-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <h3 className="text-sm font-semibold text-[#182635]">AgentWiki Local Sync</h3>
          <span className="text-[#c6d2e1]">·</span>
          <p className="break-all font-mono text-xs text-[#3d4d5e]">{LOCAL_SYNC_PACKAGE_NAME}</p>
          <span className="rounded border border-[#c5d8ff] bg-[#eaf1ff] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#174cd6]">
            {zh ? `版本 ${LOCAL_SYNC_VERSION}` : `Version ${LOCAL_SYNC_VERSION}`}
          </span>
        </div>
        <a
          href={LOCAL_SYNC_PACKAGE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#174cd6] hover:text-[#123ba8] hover:underline"
        >
          <ExternalLink size={13} />
          {zh ? '在 npm 上查看' : 'View on npm'}
        </a>
      </div>
      <p className="mt-2 text-xs leading-5 text-[#5a6978]">
        {zh
          ? '已验证自动配置 Codex、Claude Code、OpenCode；它只安装一个名为 agentwiki 的 stdio MCP 网关，统一提供远程、本地和组合工具。'
          : 'Automatic setup is verified for Codex, Claude Code, and OpenCode. It installs one stdio MCP gateway named agentwiki for remote, local, and combined tools.'}
      </p>
    </div>

    {/* Numbered timeline steps */}
    <ol className="relative mt-8 ml-3 space-y-9 border-l border-[#dbe3ed] pl-6 sm:pl-7">
      <li className="relative">
        <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
          1
        </span>
        <div>
          <h3 className="text-base font-semibold text-[#182635]">
            {zh ? '生成一次性接入指令' : 'Generate one-time connection instructions'}
          </h3>
          <p className="mt-1.5 text-sm leading-6 text-[#4a5a6b]">
            {zh
              ? '在 Agent 详情页生成完整指令，再整段复制。指令绑定固定服务地址、精确插件版本和十分钟有效的一次性安装码。'
              : 'Generate and copy the complete instruction from the Agent detail page. It binds the server address, exact plugin version, and a one-time installation code valid for ten minutes.'}
          </p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-[#4a5a6b]">
            <li>
              {zh
                ? '打开智能体详情的“访问权限”，选择目标空间和 Agent 角色。'
                : 'Open Access on the Agent detail page, then choose the target space and Agent role.'}
            </li>
            <li>
              {zh
                ? '点击“生成统一网关接入指令”，再点击“复制完整指令”；过期后重新生成。'
                : 'Click “Generate unified gateway instructions”, then “Copy complete instructions”; regenerate if expired.'}
            </li>
            <li>
              {zh
                ? '首次接入时，核对 Agent 身份和初始空间授权后，将指令交给本地 Agent。后续只需为同一 Agent 新增空间授权；现有连接按 spaceId 使用当前权限，无需再次生成接入码。'
                : 'For the first connection, check the Agent identity and initial Space grant before sharing the instructions with your local Agent. Later, grant other Spaces to the same Agent; its existing connection uses spaceId and current permissions without a new connection code.'}
            </li>
          </ol>
        </div>
      </li>

      <li className="relative">
        <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
          2
        </span>
        <div>
          <h3 className="text-base font-semibold text-[#182635]">
            {zh ? '交给本地 Agent 完成安装' : 'Let the local Agent complete setup'}
          </h3>
          <p className="mt-1.5 text-sm leading-6 text-[#4a5a6b]">
            {zh
              ? '把整段指令作为一条消息交给本地 Agent。Agent 会安装插件、注册 MCP、运行 doctor，并明确报告身份和权限检查是否成功。以下演示可以使用 OpenCode，但流程不绑定 OpenCode。'
              : 'Give the complete instruction to the local Agent as one message. It installs the package, registers MCP, runs doctor, and reports whether identity and permission checks succeeded. The example may use OpenCode, but the workflow is not OpenCode-specific.'}
          </p>
        </div>
      </li>

      <li className="relative">
        <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
          3
        </span>
        <div>
          <h3 className="text-base font-semibold text-[#182635]">
            {zh ? '扫描目录并检查预览' : 'Scan a directory and inspect the preview'}
          </h3>
          <p className="mt-1.5 mb-4 text-sm leading-6 text-[#4a5a6b]">
            {zh
              ? '告诉 Agent 本地目录和目标 Space。它会先检查代码、Markdown、TXT、PDF 或 DOCX，并展示新增、更新、删除、未变化、跳过文件、上传大小和模型边界。此时不会上传。'
              : 'Tell the Agent the local directory and target Space. It inspects code, Markdown, TXT, PDF, or DOCX and shows added, updated, deleted, unchanged, skipped files, upload size, and model boundary. Nothing is uploaded yet. The English screenshots below illustrate a Product Handbook example.'}
          </p>
          <GuideScreenshot
            src={guideScreenshot('localPreview', zh)}
            alt={zh ? '本地 Agent 执行 AgentWiki 工作流的真实示例' : 'Example local knowledge preview before upload'}
            fit="contain"
            heightClassName={zh ? 'h-52 sm:h-64' : 'h-auto'}
          />
        </div>
      </li>

      <li className="relative">
        <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
          4
        </span>
        <div>
          <h3 className="text-base font-semibold text-[#182635]">
            {zh ? '确认同步并查看结果' : 'Confirm synchronization and inspect the result'}
          </h3>
          <p className="mt-1.5 mb-4 text-sm leading-6 text-[#4a5a6b]">
            {zh
              ? 'Agent 必须询问“是否同步到 AgentWiki？”。只有你在当前对话明确同意后才会上传。Agent 会报告 Source、Run、ChangeSet 和审核状态，但不会替你审批；最终发布方式由权限和 Space 审批策略决定。'
              : 'The Agent must ask whether to sync to AgentWiki. Upload starts only after your explicit confirmation in the current conversation. The Agent reports the Source, Run, ChangeSet, and review status but never approves for you; publishing remains controlled by permissions and the Space review policy.'}
          </p>
          <div className={`grid gap-4 lg:grid-cols-2 ${zh ? '' : 'items-start'}`}>
            <GuideScreenshot
              src={guideScreenshot('localResult', zh)}
              alt={zh ? '本地 Agent 接入并发布成功的真实示例' : 'Example local knowledge synchronization result'}
              fit="contain"
              heightClassName={zh ? 'h-48 sm:h-56' : 'h-auto'}
            />
            <GuideScreenshot
              src={guideScreenshot('page', zh)}
              alt={zh ? '本地 Agent 发布的 AgentWiki 页面示例' : 'AgentWiki page published by a local Agent'}
              fit="contain"
              heightClassName={zh ? 'h-48 sm:h-56' : 'h-auto'}
            />
          </div>
        </div>
      </li>
    </ol>

    {/* Security & data boundaries specification */}
    <div className="mt-8 rounded-xl border border-[#dbe3ed] bg-[#ecf1f7] p-5">
      <h3 className="text-sm font-semibold text-[#182635]">
        {zh ? '数据与权限边界' : 'Data and permission boundaries'}
      </h3>
      <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm leading-6 text-[#3d4d5e] sm:grid-cols-2">
        <li className="flex gap-2">
          <span className="text-[#1b56e8] select-none">•</span>
          <span>
            {zh
              ? '安装只建立连接，不会自动扫描或上传。'
              : 'Installation only establishes the connection; it never scans or uploads automatically.'}
          </span>
        </li>
        <li className="flex gap-2">
          <span className="text-[#1b56e8] select-none">•</span>
          <span>
            {zh
              ? '使用远程模型前会单独说明提供方并再次询问。'
              : 'Before using a remote model, the Agent discloses the provider and asks separately.'}
          </span>
        </li>
        <li className="flex gap-2">
          <span className="text-[#1b56e8] select-none">•</span>
          <span>
            {zh
              ? '同步必须基于刚刚检查过的预览，并在当前对话再次确认。'
              : 'Synchronization must use the preview you just inspected and requires confirmation in the current conversation.'}
          </span>
        </li>
        <li className="flex gap-2">
          <span className="text-[#1b56e8] select-none">•</span>
          <span>
            {zh
              ? '凭据保存在本机，不会写进 MCP 配置或截图。'
              : 'Credentials stay on the local machine and are never written into MCP configuration or screenshots.'}
          </span>
        </li>
      </ul>
    </div>

    {/* Collapsible gateway tools table */}
    <details className="mt-4 rounded-xl border border-[#dbe3ed] bg-white px-5 py-4">
      <summary className="cursor-pointer select-none text-sm font-medium text-[#182635] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b56e8]/30">
        {zh ? '统一网关工具' : 'Unified gateway tools'}
      </summary>
      <div className="mt-4 border-t border-[#edf1f7] pt-3">
        <dl className="space-y-2.5">
          {commands.map(([command, zhDescription, enDescription]) => (
            <div
              key={command}
              className="grid grid-cols-1 gap-1.5 border-b border-[#edf1f7] pb-2.5 last:border-0 last:pb-0 sm:grid-cols-[13.5rem_1fr] sm:items-baseline sm:gap-4"
            >
              <dt className="min-w-0">
                <code className="inline-block break-all rounded bg-[#eaf1ff] px-2 py-0.5 font-mono text-xs font-medium text-[#174cd6]">
                  {command}
                </code>
              </dt>
              <dd className="text-sm text-[#4a5a6b]">{zh ? zhDescription : enDescription}</dd>
            </div>
          ))}
        </dl>
      </div>
    </details>
  </section>
);
