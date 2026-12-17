import React, { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';

interface FaqItem {
  qZh: string;
  aZh: string;
  qEn: string;
  aEn: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    qZh: '天枢（AgentWiki）和普通团队文档或传统 Wiki 有什么区别？',
    aZh: '传统 Wiki 只面向人类浏览器编辑，而天枢将网页端版本化 Markdown 空间、带证据链的知识图谱，与单一本地 stdio MCP 网关统一在同一套权限体系下。Codex、Claude Code、OpenCode 等本地智能体可以按空间角色直接检索与提交变更集，人类成员随时审核、比对与回滚。',
    qEn: 'How is AgentWiki different from a traditional team wiki?',
    aEn: 'Traditional wikis only serve human browser editing. AgentWiki unifies versioned Markdown spaces, a provenance-backed knowledge graph, and a single local stdio MCP gateway under one permission model—so Codex, Claude Code, and OpenCode can search and propose audited ChangeSets alongside human reviewers.',
  },
  {
    qZh: '本地目录同步会把我的原始代码或 .env 密钥自动上传到服务器吗？',
    aZh: '不会。local_scan_sources 仅在本机只读扫描并自动排除 .env、私钥等敏感特征文件，零网络外传；knowledge_prepare 在本机生成绑定内容哈希的新增、更新与删除差异清单，只有在你在当前对话中明确确认后，knowledge_confirm_and_sync 才会提交对应变更。',
    qEn: 'Does local directory sync automatically upload my raw source code or .env secrets?',
    aEn: 'No. local_scan_sources runs read-only on your machine with zero network calls and skips .env or credential patterns. knowledge_prepare builds a hash-bound preview of added, updated, and deleted items, and knowledge_confirm_and_sync uploads only after explicit confirmation in your session.',
  },
  {
    qZh: '支持哪些本地 AI 编程工具和笔记客户端？',
    aZh: '原生支持 Codex、Claude Code、OpenCode 以及任意兼容标准 stdio MCP 协议的智能体客户端；笔记端提供官方 Obsidian 插件，通过浏览器设备授权按空间映射本地 Vault 目录，并在同步前与服务端权威 Revision 对齐。',
    qEn: 'Which local AI coding tools and note clients are supported?',
    aEn: 'AgentWiki natively supports Codex, Claude Code, OpenCode, and any standard stdio MCP client. For personal and team notes, the official Obsidian plugin maps local vault directories to Spaces with browser device approval and server Revision alignment.',
  },
  {
    qZh: '如何防止 AI 智能体越权读取或误改团队核心文档？',
    aZh: '智能体不会自动继承所属用户的权限。你必须按空间显式授予 Reader、Editor 或 Publisher 角色，未授权空间对智能体完全不可见。核心空间可开启「始终审核」策略，让所有智能体写入先进入 ChangeSet 审核队列，由人类成员逐行查看 Diff 后再批准发布。',
    qEn: 'How does AgentWiki prevent Agents from reading unauthorized Spaces or overwriting core docs?',
    aEn: 'Agents never inherit user permissions automatically. You explicitly grant Reader, Editor, or Publisher access per Space, keeping ungranted Spaces invisible. Sensitive Spaces can enforce Always review so every Agent write enters a ChangeSet queue for human line-by-line diff approval.',
  },
  {
    qZh: '知识图谱里的关联关系是怎么产生的，可靠吗？',
    aZh: '天枢的知识图谱结合 [[Wiki 链接]]、结构化编译与语义分析按空间目录分组呈现，每条关联边都保留来源类型、原文依据摘录、置信度与关联变更记录，你可以随时点开节点回到原文核对依据。',
    qEn: 'How are Knowledge Graph links generated and verified?',
    aEn: 'AgentWiki combines [[wiki links]], structured compilation, and semantic relations grouped by Space folders. Each edge preserves its origin type, supporting excerpt, confidence score, and linked ChangeSet so you can verify provenance directly in the source page.',
  },
  {
    qZh: '个人或团队需要多长时间才能完成首次接入？',
    aZh: '只需几分钟：登录工作台创建空间并设定审核策略，复制「Agent 自助接入」页面的一段提示词发给本地 Codex / Claude Code / OpenCode，或在 Obsidian 插件中完成浏览器授权，即可开始本地预览与日常同步。',
    qEn: 'How long does initial onboarding take?',
    aEn: 'Only a few minutes: sign in to create a Space and review policy, paste the onboarding prompt into Codex, Claude Code, or OpenCode—or approve the Obsidian plugin in your browser—to begin local previews and daily sync.',
  },
];

export const ProductFaqSection: React.FC<{ zh: boolean }> = ({ zh }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="border-t border-[#182635]/[0.07] bg-[#f8fafd] py-18 sm:py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#155dfc]/15 bg-[#eaf1ff]/80 px-3 py-1 font-mono text-xs font-medium text-[#155dfc]">
            <HelpCircle size={13} />
            {zh ? '常见问题' : 'FAQ'}
          </span>
          <h2 className="mt-3.5 text-2xl font-semibold tracking-tight text-[#0f1c2e] sm:text-3xl">
            {zh ? '关于接入、安全边界与协作机制的常见疑问' : 'Frequently asked questions on onboarding, security, and governance'}
          </h2>
        </div>

        <div className="mt-10 divide-y divide-[#e2eaf4] overflow-hidden rounded-2xl border border-[#182635]/[0.08] bg-white shadow-[0_10px_30px_-16px_rgba(15,28,46,0.08)]">
          {FAQ_ITEMS.map((item, idx) => {
            const open = openIndex === idx;
            const question = zh ? item.qZh : item.qEn;
            const answer = zh ? item.aZh : item.aEn;
            return (
              <div key={item.qZh}>
                <h3 className="m-0">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`product-faq-panel-${idx}`}
                    onClick={() => setOpenIndex(open ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4.5 text-left text-sm font-semibold text-[#0f1c2e] transition hover:bg-[#f8fbff] sm:px-6 sm:text-[15px]"
                  >
                    <span>{question}</span>
                    <ChevronDown
                      size={17}
                      className={`shrink-0 text-[#5a6b7d] transition-transform duration-200 ${open ? 'rotate-180 text-[#155dfc]' : ''}`}
                    />
                  </button>
                </h3>
                <div
                  id={`product-faq-panel-${idx}`}
                  hidden={!open}
                  className="px-5 pb-5 text-sm leading-7 text-[#4c5d70] sm:px-6"
                >
                  {answer}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
