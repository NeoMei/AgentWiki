import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const DocsSync: React.FC = () => {
  const { language } = useLanguage();
  const zh = language === 'zh-CN';

  const steps = [
    {
      n: '01',
      tool: 'knowledge_prepare',
      title: zh ? '扫描（prepare）' : 'Scan (prepare)',
      desc: zh
        ? '在本地扫描源代码目录和文档文件，采集工件并组织成确定性的知识束（bundle），识别新增、修改和删除的页面。全部在本地完成，零网络调用，不上传任何内容。'
        : 'Scan source directories and document files locally, collect artifacts, and organize them into a deterministic knowledge bundle. Fully local with zero network calls; nothing is uploaded.',
      points: zh
        ? ['扫描前先排除含凭据特征的敏感文件', '生成内容哈希用于变更检测', '与本地基线比对计算 added / modified / deleted']
        : [
            'Sensitive files with credential-like patterns are excluded before scanning',
            'Content hashes are generated for change detection',
            'Compared against the local baseline to compute added / modified / deleted',
          ],
    },
    {
      n: '02',
      tool: 'knowledge_confirm_and_sync',
      title: zh ? '预览确认（confirm）' : 'Preview & Confirm',
      desc: zh
        ? '向用户展示完整的变更预览：added / modified / deleted / uploadBytes 统计和变更清单。用户明确确认后才开始上传；预览与确认之间绑定哈希，防止中途变更。'
        : 'Present the full change preview (added / modified / deleted / uploadBytes and item list). Upload begins only after explicit confirmation bound to the exact preview hash.',
      points: zh
        ? ['预览哈希绑定，确认前若内容变化则自动中止', '必须有当前对话明确的确认指令才会执行', '未确认的预览到期自动失效']
        : [
            'Preview hash prevents content drift before confirmation',
            'Requires explicit confirmation in the current conversation to proceed',
            'Unconfirmed previews expire automatically',
          ],
    },
    {
      n: '03',
      tool: 'knowledge_confirm_and_sync',
      title: zh ? '同步（sync）' : 'Sync',
      desc: zh
        ? '推送前先拉取服务端最新 Revision 执行三方合并检测。若服务端版本在预览后发生变化或存在真实冲突，同步会被拒绝并提示重新 prepare，绝不静默覆盖。'
        : 'Pulls the latest server Revision before pushing to perform a three-way merge check. If the server changed or a conflict is detected, sync aborts cleanly instead of overwriting.',
      points: zh
        ? ['推送前先校验基线版本，防止基于过期内容覆盖', '真实合并冲突必须由人工确认处理', '同步成功后生成附带来源 commit 和证据链的新版本']
        : [
            'Checks server baseline before push to prevent stale overwrites',
            'Real merge conflicts require human resolution',
            'Produces a new version with source commit and evidence chain',
          ],
    },
    {
      n: '04',
      tool: 'knowledge_pull',
      title: zh ? '拉取（pull）' : 'Pull',
      desc: zh
        ? '从服务端权威 Revision 刷新本地工作区，使本地基线与空间最新版本保持一致。其他成员或智能体发布的变更可通过 pull 增量同步到本地。'
        : 'Refreshes the local workspace from the authoritative server Revision, keeping local baselines aligned with incremental updates published by teammates or other Agents.',
      points: zh
        ? ['始终以服务端 Revision 为权威版本', '本地工作区向服务端版本对齐', '支持增量刷新，无需全量重新扫描']
        : [
            'The server Revision is always authoritative',
            'Local workspace baselines align to the server',
            'Supports incremental refresh without a full rescan',
          ],
    },
  ] as const;

  return (
    <article className="min-w-0 max-w-3xl text-[#182635]">
      <header className="border-b border-[#dbe3ed] pb-8">
        <p className="font-mono text-xs font-semibold tracking-wide text-[#1b56e8]">
          {zh ? 'DOCUMENTATION · 知识同步工作流' : 'DOCUMENTATION · KNOWLEDGE SYNC'}
        </p>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[#182635] sm:text-3xl">
          {zh ? '知识同步工作流' : 'Knowledge Sync Workflow'}
        </h1>
        <p className="mt-3 text-[15px] leading-7 text-[#4a5a6b]">
          {zh
            ? '扫描、预览、同步、拉取的确定性流程与冲突处理机制。'
            : 'The deterministic scan, preview, sync, and pull flow with conflict handling.'}
        </p>
      </header>

      <section className="pt-8 pb-10">
        <p className="text-sm leading-7 text-[#4a5a6b] sm:text-[15px]">
          {zh
            ? '知识同步是 AgentWiki 连接本地代码仓库与远程知识空间的核心机制。整个流程采用「先本地扫描、再核对预览、经明确同意后上传」的确定性设计，每一步均可回退、可审计，不静默覆盖既有文档。'
            : 'Knowledge sync connects local repositories with remote Spaces through a deterministic "scan locally, inspect preview, confirm before upload" pipeline. Every stage is reversible and auditable.'}
        </p>

        <ol className="mt-6 divide-y divide-[#dbe3ed] overflow-hidden rounded-2xl border border-[#dbe3ed] bg-white">
          {steps.map((s) => (
            <li key={s.n} className="p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1b56e8]">{s.n}</span>
                  <h2 className="text-base font-semibold text-[#182635]">{s.title}</h2>
                </div>
                <code className="rounded bg-[#eaf1ff] px-2 py-0.5 font-mono text-xs font-medium text-[#174cd6]">
                  {s.tool}
                </code>
              </div>
              <p className="mt-2.5 text-sm leading-6 text-[#4a5a6b]">{s.desc}</p>
              <ul className="mt-3 space-y-1.5 text-xs leading-5 text-[#4a5a6b] sm:text-sm">
                {s.points.map((p, j) => (
                  <li key={j} className="flex items-start gap-2">
                    <span className="text-[#1b56e8] select-none">•</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>

        <p className="mt-6 rounded-xl bg-[#ecf1f7] px-4 py-3.5 text-[13px] leading-6 text-[#3d4d5e]">
          <strong className="font-semibold text-[#182635]">{zh ? '权威版本原则：' : 'Authoritative revision: '}</strong>
          {zh
            ? '服务端 Revision 始终是唯一权威版本，本地工作区向其对齐。多人或多智能体并行协作时，任何基线冲突都会在同步前被拦截并交由人工确认处理。'
            : 'The server Revision is always authoritative. When multiple people or Agents collaborate concurrently, baseline conflicts are caught before sync and surfaced for human resolution.'}
        </p>
      </section>

      <footer className="flex items-center justify-between border-t border-[#dbe3ed] pt-8 text-sm">
        <Link to="/guide/docs/security" className="text-[#5a6978] hover:text-[#182635]">
          &larr; {zh ? '安全模型' : 'Security'}
        </Link>
        <Link to="/guide" className="inline-flex items-center gap-1 font-medium text-[#174cd6] hover:text-[#123ba8]">
          {zh ? '使用指南' : 'Guide'} <ArrowRight size={14} />
        </Link>
      </footer>
    </article>
  );
};
