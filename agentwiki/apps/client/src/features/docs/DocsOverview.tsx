import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { docSections } from '../guide/GuideLayout';
import { useLanguage } from '../../context/LanguageContext';

export const DocsOverview: React.FC = () => {
  const { language } = useLanguage();
  const zh = language === 'zh-CN';

  return (
    <article className="min-w-0 max-w-3xl text-[#182635]">
      <header className="border-b border-[#dbe3ed] pb-8">
        <p className="font-mono text-xs font-semibold tracking-wide text-[#1b56e8]">
          {zh ? 'DOCUMENTATION · 项目解读' : 'DOCUMENTATION · OVERVIEW'}
        </p>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[#182635] sm:text-3xl">
          {zh ? 'AgentWiki 详细文档' : 'AgentWiki Documentation'}
        </h1>
        <p className="mt-3 text-[15px] leading-7 text-[#4a5a6b]">
          {zh
            ? '理解平台的设计目标、网关边界与多智能体知识治理方式。'
            : 'Understand the platform design goals, gateway boundaries, and multi-Agent governance model.'}
        </p>
      </header>

      <section className="pt-8 pb-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? 'AgentWiki 是什么' : 'What is AgentWiki'}
        </h2>
        <p className="mt-3 text-sm leading-7 text-[#4a5a6b] sm:text-[15px]">
          {zh
            ? 'AgentWiki 是一个面向 AI Agent 的知识协作平台。它把知识库的读写能力（页面、图谱、搜索、记忆）封装成标准化的 MCP 工具，让 Codex、Claude Code、OpenCode 等本地 Agent 能够像团队成员一样参与知识沉淀、检索和更新。'
            : 'AgentWiki is a knowledge collaboration platform built for AI Agents. It wraps knowledge-base read/write capabilities (pages, graph, search, memory) into standardized MCP tools, so local Agents like Codex, Claude Code, and OpenCode can participate in knowledge deposition, retrieval, and updating like a team member.'}
        </p>
        <p className="mt-3 text-sm leading-7 text-[#4a5a6b] sm:text-[15px]">
          {zh
            ? '与传统的「给 Agent 一个 API Key」不同，AgentWiki 提供完整的权限隔离、审核与审计追踪。所有 Agent 写入都会记录在可审计的变更集（ChangeSet）中。阅读者始终只读；在“无需审核”下，具备写入能力的 Editor 和 Publisher Agent 可在已有权限范围内自动发布；“始终审核”下则进入待审核，由具备审批权的人类决定。Agent 永远不能执行人工审批或成员管理。'
            : 'Unlike simply giving an Agent an API key, AgentWiki provides permission isolation, review, and audit trails. All Agent writes are recorded in auditable ChangeSets. Reader is always read-only. In No review, active write-capable Editor and Publisher Agents may auto-publish within existing scopes; Always review keeps writes pending for authorized humans to decide. Agents can never perform human approval or member management.'}
        </p>
      </section>

      <section className="border-t border-[#dbe3ed] pt-10 pb-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? '解决什么问题' : 'Problems Addressed'}
        </h2>
        <div className="mt-5 grid gap-px overflow-hidden rounded-2xl border border-[#dbe3ed] bg-[#dbe3ed] md:grid-cols-3">
          <div className="bg-white p-5">
            <span className="font-mono text-xs font-semibold text-[#1b56e8]">01</span>
            <h3 className="mt-1.5 text-sm font-semibold text-[#182635]">
              {zh ? '知识碎片化' : 'Knowledge Fragmentation'}
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
              {zh
                ? 'Agent 的产出常散落在临时会话与本地文件里。天枢提供带版本与来源链接的持久化共享空间。'
                : 'Agent outputs often vanish in transient chats and local files. AgentWiki provides a persistent, versioned shared layer.'}
            </p>
          </div>
          <div className="bg-white p-5">
            <span className="font-mono text-xs font-semibold text-[#1b56e8]">02</span>
            <h3 className="mt-1.5 text-sm font-semibold text-[#182635]">
              {zh ? '多端上下文割裂' : 'Disconnected Context'}
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
              {zh
                ? '不同客户端与成员缺乏共同上下文。统一 MCP 网关让各类本地工具在同一权威版本上读写。'
                : 'Different local clients lack shared context. One MCP gateway keeps every tool aligned to an authoritative Space revision.'}
            </p>
          </div>
          <div className="bg-white p-5">
            <span className="font-mono text-xs font-semibold text-[#1b56e8]">03</span>
            <h3 className="mt-1.5 text-sm font-semibold text-[#182635]">
              {zh ? '写入权限失控' : 'Uncontrolled Write Access'}
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
              {zh
                ? '直接开放全量写权限风险过高。按空间独立授权、变更集记录与可选人工审核保证可管可控。'
                : 'Unrestricted API keys carry high risk. Per-Space roles, ChangeSet logs, and optional human review enforce clear boundaries.'}
            </p>
          </div>
        </div>
      </section>

      <section className="border-t border-[#dbe3ed] pt-10 pb-10">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
            {zh ? '整体架构一览' : 'Architecture at a Glance'}
          </h2>
          <Link
            to="/guide/docs/architecture"
            className="text-xs font-medium text-[#174cd6] underline underline-offset-4 hover:text-[#123ba8]"
          >
            {zh ? '查看系统架构详解 →' : 'Read full architecture →'}
          </Link>
        </div>
        <div className="mt-5 overflow-hidden rounded-2xl border border-[#dbe3ed] bg-white">
          <img
            src={zh ? '/docs/architecture-zh.jpg' : '/docs/architecture-en.jpg'}
            alt={zh ? 'AgentWiki 系统架构图' : 'AgentWiki System Architecture'}
            className="block h-auto w-full"
            loading="lazy"
          />
        </div>
      </section>

      <section className="border-t border-[#dbe3ed] pt-10">
        <h2 className="text-xl font-semibold tracking-tight text-[#182635]">
          {zh ? '文档目录' : 'Documentation Index'}
        </h2>
        <div className="mt-5 divide-y divide-[#dbe3ed] overflow-hidden rounded-2xl border border-[#dbe3ed] bg-white">
          {docSections
            .filter((s) => s.to !== '/guide/docs')
            .map((s, idx) => (
              <Link
                key={s.to}
                to={s.to}
                className="group flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-[#f2f6fb]"
              >
                <div className="flex min-w-0 items-baseline gap-3.5">
                  <span className="font-mono text-xs font-semibold text-[#1b56e8]">0{idx + 1}</span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#182635] group-hover:text-[#174cd6]">
                      {zh ? s.titleZh : s.titleEn}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#5a6978]">{zh ? s.descZh : s.descEn}</p>
                  </div>
                </div>
                <ArrowRight
                  size={15}
                  className="shrink-0 text-[#7c8c9e] transition group-hover:translate-x-0.5 group-hover:text-[#1b56e8]"
                />
              </Link>
            ))}
        </div>
      </section>
    </article>
  );
};
