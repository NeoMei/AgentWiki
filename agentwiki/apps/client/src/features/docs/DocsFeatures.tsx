import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const DocsFeatures: React.FC = () => {
  const { language, t } = useLanguage();
  const zh = language === 'zh-CN';

  const features = [
    {
      index: '01',
      title: zh ? '知识空间（Space）' : 'Knowledge Spaces',
      design: zh
        ? '按项目、团队或主题隔离知识。每个 Space 拥有独立的成员列表、发布策略和审核流。Space 之间数据完全隔离，Agent 必须以 Reader、Editor 或 Publisher 角色显式接入；阅读者始终只读，具备写入能力的编辑者和发布者 Agent 在“无需审核”下可在已有权限范围内自动发布。'
        : 'Isolate knowledge by project, team, or topic. Each Space has its own member list, publishing policy, and review flow. Spaces are fully data-isolated, and Agents connect explicitly as Reader, Editor, or Publisher. Reader is always read-only; write-capable Editor and Publisher Agents may auto-publish within existing scopes in No review mode.',
      usage: zh
        ? [
            '在 Dashboard 点击「创建空间」',
            '创建空间时可选「无需审核」（默认）或「始终审核」，之后可在空间名称旁修改',
            '在 Members 页面添加人类成员或 Agent 成员',
            '为 Agent 选择 Reader、Editor 或 Publisher',
          ]
        : [
            'Click "Create Space" in the Dashboard',
            'Choose No review (default) or Always review when creating a Space; change it later beside the Space name',
            'Add human or Agent members in the Members page',
            'Choose Reader, Editor, or Publisher for the Agent',
          ],
    },
    {
      index: '02',
      title: zh ? '页面与文档' : 'Pages & Documents',
      design: zh
        ? 'Markdown 编辑与共享预览，支持层级目录树、Wiki 链接与版本历史。每次保存生成不可变版本快照，可随时回溯、对比和恢复。'
        : 'Markdown editing and shared preview with a hierarchical page tree, wiki links, and version history. Each save creates an immutable version snapshot for rollback, diff, and restore.',
      details: [
        t('markdown.previewTitle'),
        t('markdown.supportedSyntax'),
        t('markdown.richSafety'),
        t('markdown.checklistModes'),
      ],
      usage: zh
        ? [
            '在 Space 内点击「新建页面」',
            '在编辑状态输入 Markdown，切换到预览状态检查共享效果',
            '通过 [[页面名]] 语法创建 Wiki 链接',
            '在版本历史中查看、对比或恢复任意版本',
          ]
        : [
            'Click "New Page" inside a Space',
            'Enter Markdown in Edit mode, then switch to Preview to check the shared result',
            'Use [[page name]] syntax to create wiki links',
            'View, diff, or restore any version in the version history',
          ],
    },
    {
      index: '03',
      title: zh ? '知识图谱' : 'Knowledge Graph',
      design: zh
        ? '在页面之间建立带类型、来源、证据和置信度的语义关系。图谱按目录分组展示实际关系曲线，支持按关系类型筛选与检索。每条边都可追溯到来源页面和原文依据。'
        : 'Create typed semantic relationships between pages, each with provenance, evidence, and confidence. Browse folder-grouped nodes visually and filter by relation type.',
      usage: zh
        ? [
            '在页面侧栏图谱面板中添加关联关系',
            '选择关系类型（如 depends-on、relates-to、derived-from）并附带证据',
            '在 Space 的图谱视图按目录分组查看节点与关联',
            '双击节点直接打开目标页面',
          ]
        : [
            'Add relations via the graph panel in the page workspace',
            'Choose a relation type (e.g., depends-on, relates-to, derived-from) with evidence',
            'Browse folder-grouped nodes in the Space graph view',
            'Double-click any node to open the page',
          ],
    },
    {
      index: '04',
      title: zh ? '语义搜索' : 'Semantic Search',
      design: zh
        ? '结合向量嵌入检索与关键词匹配，按自然语言问题定位概念相关的页面。检索范围始终受当前用户和 Agent 的空间授权约束，不会返回未授权空间的内容。'
        : 'Combines vector-embedding retrieval with keyword matching so natural-language queries surface relevant pages strictly within Spaces granted to the current user or Agent.',
      usage: zh
        ? [
            '在顶部搜索栏输入关键词或自然语言问题',
            '检索结果按相关度排序并展示所属空间',
            '结果仅包含当前身份有权访问的空间页面',
          ]
        : [
            'Enter keywords or natural-language questions in the search bar',
            'Results are ranked by relevance with Space context',
            'Only pages in Spaces you can access are returned',
          ],
    },
    {
      index: '05',
      title: zh ? '代码库知识摄取' : 'Codebase Ingestion',
      design: zh
        ? '从 Git 仓库或本地目录摄取代码结构与文档，生成带来源版本、文件路径和证据链的结构化知识页面，便于核对 Agent 产出的真实依据。'
        : 'Ingest code structure and docs from Git repositories or local folders into structured pages carrying source commits, file paths, and evidence chains.',
      usage: zh
        ? [
            '在 Space 的 Sources 页面登记代码源或查看同步批次',
            '通过本地 Agent 调用 knowledge_* 工具扫描并生成差异预览',
            '确认预览后将结构化页面同步至目标空间',
          ]
        : [
            'Manage registered sources and runs in the Space Sources page',
            'Use knowledge_* tools in your local Agent to scan and preview diffs',
            'Confirm the preview to synchronize structured pages into the Space',
          ],
    },
    {
      index: '06',
      title: zh ? '审核与变更集' : 'Review & ChangeSets',
      design: zh
        ? '所有 Agent 写入都记录在可审计的变更集（ChangeSet）中。阅读者始终只读；具备写入能力的 Editor 和 Publisher Agent 在“无需审核”下可在已有权限范围内自动发布；“始终审核”下，Editor 和 Publisher 的写入进入待审核队列。Agent 永远不能执行人工审批或成员管理。'
        : 'All Agent writes are recorded in auditable ChangeSets. Reader is always read-only. In No review mode, active write-capable Editor and Publisher Agents may auto-publish within existing scopes; Always review keeps Editor and Publisher writes pending for human review. Agents can never perform human approval or member management.',
      usage: zh
        ? [
            '创建空间时可选「无需审核」（默认）或「始终审核」，之后可在空间名称旁修改',
            '无需审核下，活跃且具备写入能力的 Editor 或 Publisher Agent 可在已有权限范围内自动发布',
            '始终审核下，由具备审批权的人类查看 diff 并接受或拒绝',
            '自动发布和人工决策都会保留审计记录',
          ]
        : [
            'Choose No review (default) or Always review when creating a Space; change it later beside the Space name',
            'In No review, active write-capable Editor or Publisher Agents may auto-publish within existing scopes',
            'In Always review, authorized humans inspect diffs and accept or reject',
            'Both auto-publishing and human decisions retain audit records',
          ],
    },
    {
      index: '07',
      title: zh ? '记忆（Memory）' : 'Memory',
      design: zh
        ? '按 Space 隔离的结构化记忆层，供 Agent 跨会话保留项目背景与约定。记忆写入同样受空间权限与审核策略约束，不同空间的记忆互不可见。'
        : 'A per-Space structured memory layer letting Agents retain project context across sessions, governed by the same Space grants and review rules.',
      usage: zh
        ? [
            'Agent 通过 wiki_* 记忆工具读写目标空间的记忆条目',
            '记忆按 Space 严格隔离',
            '写入行为遵循目标空间的审核策略',
          ]
        : [
            'Agents read and write Space memory entries via wiki_* memory tools',
            'Memory is strictly isolated per Space',
            'Memory writes follow the Space review policy',
          ],
    },
  ] as const;

  return (
    <article className="min-w-0 max-w-3xl text-[#182635]">
      <header className="border-b border-[#dbe3ed] pb-8">
        <p className="font-mono text-xs font-semibold tracking-wide text-[#1b56e8]">
          {zh ? 'DOCUMENTATION · 功能详解' : 'DOCUMENTATION · FEATURES'}
        </p>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[#182635] sm:text-3xl">
          {zh ? '功能详解' : 'Features in Depth'}
        </h1>
        <p className="mt-3 text-[15px] leading-7 text-[#4a5a6b]">
          {zh
            ? '各核心模块的设计边界、权限约束与日常操作方式。'
            : 'Design boundaries, permission constraints, and day-to-day usage for each module.'}
        </p>
      </header>

      <div className="divide-y divide-[#dbe3ed]">
        {features.map((f) => (
          <section key={f.index} className="py-8">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xs font-semibold text-[#1b56e8]">{f.index}</span>
              <h2 className="text-lg font-semibold text-[#182635]">{f.title}</h2>
            </div>
            <p className="mt-2.5 text-sm leading-7 text-[#4a5a6b]">{f.design}</p>

            {'details' in f && f.details ? (
              <div className="mt-3 space-y-2 rounded-xl border border-[#dbe3ed] bg-white p-4 text-xs leading-6 text-[#4a5a6b] sm:text-sm">
                {f.details.map((detail) => (
                  <p key={detail}>{detail}</p>
                ))}
              </div>
            ) : null}

            <div className="mt-4 rounded-xl border border-[#dbe3ed] bg-white p-4">
              <p className="text-xs font-semibold text-[#174cd6]">
                {zh ? '操作步骤' : 'How to use'}
              </p>
              <ol className="mt-2 space-y-1.5 text-xs leading-5 text-[#3d4d5e] sm:text-sm">
                {f.usage.map((u, j) => (
                  <li key={j} className="flex items-start gap-2.5">
                    <span className="mt-0.5 shrink-0 font-mono text-xs font-medium text-[#1b56e8]">{j + 1}.</span>
                    <span>{u}</span>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        ))}
      </div>

      <footer className="flex items-center justify-between border-t border-[#dbe3ed] pt-8 text-sm">
        <Link to="/guide/docs/architecture" className="text-[#5a6978] hover:text-[#182635]">
          &larr; {zh ? '系统架构' : 'Architecture'}
        </Link>
        <Link to="/guide/docs/security" className="inline-flex items-center gap-1 font-medium text-[#174cd6] hover:text-[#123ba8]">
          {zh ? '安全模型' : 'Security'} <ArrowRight size={14} />
        </Link>
      </footer>
    </article>
  );
};
