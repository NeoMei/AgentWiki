import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const DocsSecurity: React.FC = () => {
  const { language } = useLanguage();
  const zh = language === 'zh-CN';

  return (
    <article className="min-w-0 max-w-3xl text-[#182635]">
      <header className="border-b border-[#dbe3ed] pb-8">
        <p className="font-mono text-xs font-semibold tracking-wide text-[#1b56e8]">
          {zh ? 'DOCUMENTATION · 安全模型' : 'DOCUMENTATION · SECURITY MODEL'}
        </p>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[#182635] sm:text-3xl">
          {zh ? '安全模型' : 'Security Model'}
        </h1>
        <p className="mt-3 text-[15px] leading-7 text-[#4a5a6b]">
          {zh
            ? '统一 Agent 角色、Space 治理、审核流与审计追踪。'
            : 'Unified Agent roles, Space governance, review flow, and audit trails.'}
        </p>
      </header>

      <section className="pt-8 pb-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? '单一授权，三道运行时门槛' : 'One Authorization, Three Runtime Gates'}
        </h2>
        <p className="mt-2.5 text-sm leading-7 text-[#4a5a6b]">
          {zh
            ? 'AgentGrant 的 Space 角色是唯一权限事实。每次请求还必须通过连接有效性和审核策略检查；任一门槛收紧都会立即生效：'
            : 'The AgentGrant Space role is the sole permission fact. Every request must also pass connection-lifecycle and review-policy checks; tightening any gate takes effect immediately:'}
        </p>

        <div className="mt-5 divide-y divide-[#dbe3ed] overflow-hidden rounded-2xl border border-[#dbe3ed] bg-white">
          <div className="p-5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-xs font-semibold text-[#1b56e8]">01</span>
              <h3 className="text-base font-semibold text-[#182635]">
                {zh ? '连接身份' : 'Connection Identity'}
              </h3>
            </div>
            <p className="mt-2 text-sm leading-6 text-[#4a5a6b]">
              {zh
                ? '凭据只标识 Agent 身份并管理有效期和撤销状态，不绑定某个 Space，也不保存角色或 scopes。Agent 接入一次后，操作按 spaceId 实时校验独立的 Space 授权；新增授权无需生成新的接入码。'
                : 'A credential identifies the Agent and has its own expiry and revocation lifecycle. It is not bound to a Space and stores neither a role nor scopes. After connecting once, each operation checks the independent Space grant by spaceId; adding a grant needs no new connection code.'}
            </p>
            <p className="mt-2 text-sm leading-6 text-[#4a5a6b]">
              {zh
                ? '撤销操作只撤销该凭据对应的连接；现有会话、其他有效连接与 Space 授权各自独立。暂停或撤销 Agent 才是全局停止。凭据密钥只在连接兑换时交付，之后不可读取。'
                : 'Revoking a credential revokes only that credential and its connection; existing sessions, other active connections, and Space authorizations remain independent. Pausing or revoking the Agent is the global stop. The credential secret is delivered only during connection exchange and cannot be read again.'}
            </p>
          </div>

          <div className="p-5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-xs font-semibold text-[#1b56e8]">02</span>
              <h3 className="text-base font-semibold text-[#182635]">
                {zh ? 'Space 授权角色' : 'Space Authorization Role'}
              </h3>
            </div>
            <p className="mt-2 text-sm leading-6 text-[#4a5a6b]">
              {zh
                ? 'Reader、Editor 或 Publisher 是 Agent 在该 Space 的唯一权限事实，scopes 在请求时由这个角色派生。未授权的 Space 完全不可见；角色降级会立即收紧该 Agent 对此空间的访问。'
                : 'Reader, Editor, or Publisher is the sole permission fact for the Agent in that Space; scopes are derived from this role at request time. Unauthorized Spaces are invisible, and downgrading the role immediately tightens that Agent’s access to the affected Space.'}
            </p>
          </div>

          <div className="p-5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-xs font-semibold text-[#1b56e8]">03</span>
              <h3 className="text-base font-semibold text-[#182635]">
                {zh ? '审核策略（Approval Policy）' : 'Approval Policy'}
              </h3>
            </div>
            <p className="mt-2 text-sm leading-6 text-[#4a5a6b]">
              {zh
                ? '阅读者始终只读；Editor 和 Publisher 都具备写入能力，Space 策略决定写入是否进入人工审核：'
                : 'Reader is always read-only; Editor and Publisher are write-capable. The Space policy determines whether writes need human review:'}
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-sm leading-6 text-[#4a5a6b]">
              <li>
                <code className="rounded bg-[#eaf1ff] px-1.5 py-0.5 font-mono text-xs font-medium text-[#174cd6]">
                  always-review
                </code>{' '}
                {zh
                  ? '（始终审核）：Editor 与 Publisher 写入均进入待审核队列，由具备审批权的人类决定。'
                  : '(Always review): Editor and Publisher writes enter the pending review queue for an authorized human to decide.'}
              </li>
              <li>
                <code className="rounded bg-[#eaf1ff] px-1.5 py-0.5 font-mono text-xs font-medium text-[#174cd6]">
                  no-review
                </code>{' '}
                {zh
                  ? '（无需审核）：活跃且具备写入能力的 Editor 和 Publisher Agent 可在已有权限范围内自动发布；历史 scoped-auto-publish 值按此模式兼容。'
                  : '(No review): active write-capable Editor and Publisher Agents may auto-publish within existing scopes; legacy scoped-auto-publish values are treated as this mode.'}
              </li>
            </ul>
            <p className="mt-3 text-sm leading-6 text-[#4a5a6b]">
              {zh
                ? 'Agent 永远不能执行人工审批或成员管理，也永远不具备 review:decide。'
                : 'Agents can never perform human approval or member management and never receive review:decide.'}
            </p>
          </div>
        </div>

        <p className="mt-5 rounded-xl bg-[#ecf1f7] px-4 py-3.5 text-[13px] leading-6 text-[#3d4d5e]">
          {zh
            ? '即使单个连接凭据泄露，影响面也仅限于已显式授权的空间与角色上限：未授权空间完全不可见，空间审核策略无法绕过，且每次请求均写入审计日志。'
            : 'Even if a connection credential leaks, exposure stays bounded to explicitly granted Spaces and role limits: ungranted Spaces remain invisible, review policy cannot be bypassed, and every call is logged.'}
        </p>
      </section>

      <section className="border-t border-[#dbe3ed] pt-10 pb-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? '审核流（ChangeSet）' : 'Review Flow (ChangeSet)'}
        </h2>
        <p className="mt-2.5 text-sm leading-7 text-[#4a5a6b]">
          {zh
            ? '每次获得授权的 Agent 写入（创建、更新、删除页面或图谱关系）都会形成可审计的变更集（ChangeSet）；它进入待审核还是自动发布，由角色与 Space 策略共同决定：'
            : 'Every authorized Agent write (create, update, delete pages or graph relations) creates an auditable ChangeSet. Its role and Space policy determine whether it enters pending review or auto-publishes:'}
        </p>
        <ol className="mt-4 space-y-2 rounded-2xl border border-[#dbe3ed] bg-white p-5 text-sm leading-6 text-[#3d4d5e]">
          {[
            zh
              ? '阅读者始终只读；编辑者和发布者在“无需审核”下可在已有权限范围内自动发布'
              : 'Reader is always read-only; Editor and Publisher Agents may auto-publish within existing scopes in No review',
            zh
              ? '“始终审核”下，编辑者和发布者写入进入待审核 ChangeSet'
              : 'Always review keeps Editor and Publisher writes in pending-review ChangeSets',
            zh
              ? '具备审批权的人类在审核页面查看待处理变更及完整 diff'
              : 'Authorized humans inspect pending changes and their complete diffs on the review page',
            zh
              ? '人类审批人可以逐项或整体接受、拒绝；Agent 永远没有 review:decide'
              : 'Human approvers can accept or reject items or the whole set; Agents never have review:decide',
            zh ? '自动发布与人工决策都记录到审计日志' : 'Both auto-publishing and human decisions are recorded in the audit log',
          ].map((step, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="mt-0.5 shrink-0 font-mono text-xs font-semibold text-[#1b56e8]">0{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t border-[#dbe3ed] pt-10 pb-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? '审计与证据链' : 'Audit & Evidence Chain'}
        </h2>
        <p className="mt-2.5 text-sm leading-7 text-[#4a5a6b]">
          {zh
            ? 'AgentWiki 为每次知识写入保留完整的追溯记录：'
            : 'AgentWiki retains a complete provenance record for every knowledge write:'}
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-[#4a5a6b]">
          <li>
            <strong className="font-semibold text-[#182635]">{zh ? '操作身份：' : 'Actor identity: '}</strong>
            {zh ? '记录具体是哪个 Agent 或人类成员发起了变更。' : 'Records which specific Agent or human member initiated the change.'}
          </li>
          <li>
            <strong className="font-semibold text-[#182635]">{zh ? '来源版本：' : 'Source revision: '}</strong>
            {zh ? '代码摄取与同步生成的页面附带来源 commit、文件路径和行号证据。' : 'Ingested and synced pages retain source commit, file path, and line evidence.'}
          </li>
          <li>
            <strong className="font-semibold text-[#182635]">{zh ? '变更历史：' : 'Version snapshots: '}</strong>
            {zh ? '每次发布形成不可变历史版本，可查看完整 diff 并随时回滚。' : 'Every published update creates an immutable snapshot with full diff and rollback.'}
          </li>
          <li>
            <strong className="font-semibold text-[#182635]">{zh ? '审批记录：' : 'Review decision: '}</strong>
            {zh ? '保留谁在何时批准或拒绝了哪个 ChangeSet。' : 'Records who approved or rejected each ChangeSet and when.'}
          </li>
        </ul>
      </section>

      <footer className="flex items-center justify-between border-t border-[#dbe3ed] pt-8 text-sm">
        <Link to="/guide/docs/features" className="text-[#5a6978] hover:text-[#182635]">
          &larr; {zh ? '功能详解' : 'Features'}
        </Link>
        <Link to="/guide/docs/sync" className="inline-flex items-center gap-1 font-medium text-[#174cd6] hover:text-[#123ba8]">
          {zh ? '知识同步工作流' : 'Sync Workflow'} <ArrowRight size={14} />
        </Link>
      </footer>
    </article>
  );
};
