import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { GuideScreenshot } from './GuideScreenshot';
import { guideScreenshot } from './guideScreenshots';
import { LocalSyncGuideSection } from './LocalSyncGuideSection';
import { GatewayGuidePreview } from './GatewayGuidePreview';

const TOC_SECTIONS = [
  { id: 'workflow', zh: '上手流程', en: 'Workflow' },
  { id: 'existing-agent', zh: '已有智能体接入', en: 'Existing Agents' },
  { id: 'local-sync', zh: '本地知识同步', en: 'Local Sync' },
  { id: 'permissions', zh: '权限模型', en: 'Permission Model' },
  { id: 'capabilities', zh: '工作区能力', en: 'Capabilities' },
] as const;

export const UsageGuide: React.FC = () => {
  const { language, t } = useLanguage();
  const zh = language === 'zh-CN';
  const [activeSection, setActiveSection] = useState<string>('workflow');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const elements = TOC_SECTIONS
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-88px 0px -65% 0px', threshold: [0, 0.25] },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const roleSpecs = [
    {
      role: 'Reader',
      scopeZh: '只读访问',
      scopeEn: 'Read-only',
      descZh: '读取已授权空间的页面、知识图谱与检索结果，不具备任何写入能力。',
      descEn: 'Reads pages, graph links, and search results in granted Spaces without write access.',
    },
    {
      role: 'Editor',
      scopeZh: '读写与提交变更',
      scopeEn: 'Read & write',
      descZh: '可创建和更新页面；“无需审核”空间内自动发布，“始终审核”空间内进入待审核队列。',
      descEn: 'Creates and edits pages; auto-publishes under No review or enters review under Always review.',
    },
    {
      role: 'Publisher',
      scopeZh: '最高 Agent 角色',
      scopeEn: 'Highest Agent grant',
      descZh: '管理员或所有者可授予的上限角色；同样受空间审核策略约束，无人工审批或成员管理权。',
      descEn: 'Maximum grant assignable by Admins or Owners; still bound by Space review policy.',
    },
  ] as const;

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_11rem] xl:gap-10">
      <article className="min-w-0 max-w-3xl text-[#182635]">
        {/* Editorial Header */}
        <header className="border-b border-[#dbe3ed] pb-8">
          <p className="text-xs font-semibold tracking-wider text-[#1b56e8]">
            {zh ? '使用指南 · MCP 统一网关与知识空间' : 'USAGE GUIDE · UNIFIED MCP GATEWAY & SPACES'}
          </p>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[#182635] sm:text-3xl">
            {t('brand.guideTitle')}
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-7 text-[#4a5a6b]">
            {zh
              ? '天枢把知识空间的页面读写、检索和变更审核封装为标准 MCP 工具。先在网页端创建空间，再按“首次自助接入”或“已有智能体授权”连接你的本地 Agent。'
              : 'AgentWiki exposes Space pages, search, and change review as standard MCP tools. Create a Space on the web first, then connect your local Agent either as a new identity or through an existing Agent grant.'}
          </p>
        </header>

        {/* Section 1: Core Workflow & Scenario Routing */}
        <section id="workflow" className="scroll-mt-24 pt-8 pb-10">
          <p className="font-mono text-xs font-semibold text-[#1b56e8]">
            {zh ? '01 / 基本流程' : '01 / CORE WORKFLOW'}
          </p>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-[#182635]">
            {zh ? '三步完成空间与智能体准备' : 'Prepare a Space and connect your Agent'}
          </h2>

          <ol className="mt-5 grid gap-px overflow-hidden rounded-2xl border border-[#dbe3ed] bg-[#dbe3ed] sm:grid-cols-3">
            <li className="bg-white p-5">
              <span className="font-mono text-xs font-semibold text-[#1b56e8]">01</span>
              <h3 className="mt-1.5 text-sm font-semibold text-[#182635]">
                {zh ? '创建空间' : 'Create a Space'}
              </h3>
              <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                {zh
                  ? '登录后在工作台创建空间，按项目或团队划分独立的文档目录与审核策略。'
                  : 'Sign in to the Dashboard and create a Space to organize pages and review policy by project or team.'}
              </p>
            </li>
            <li className="bg-white p-5">
              <span className="font-mono text-xs font-semibold text-[#1b56e8]">02</span>
              <h3 className="mt-1.5 text-sm font-semibold text-[#182635]">
                {zh ? '编写页面' : 'Write pages'}
              </h3>
              <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                {zh
                  ? '使用 Markdown 编写文档，在共享预览中核对排版结果，每次保存自动留存版本历史。'
                  : 'Author pages in Markdown, check formatting in shared preview, and keep version history on every save.'}
              </p>
            </li>
            <li className="bg-white p-5">
              <span className="font-mono text-xs font-semibold text-[#1b56e8]">03</span>
              <h3 className="mt-1.5 text-sm font-semibold text-[#182635]">
                {zh ? '接入 Agent' : 'Connect an Agent'}
              </h3>
              <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                {zh
                  ? '把接入指令交给目标智能体，完成浏览器确认或一次性安装码兑换，校验读写权限。'
                  : 'Pass the setup prompt to your local Agent, complete browser confirmation or code exchange, and verify read access.'}
              </p>
            </li>
          </ol>

          {/* Scenario Routing Ledger */}
          <div className="mt-4 overflow-hidden rounded-2xl border border-[#dbe3ed] bg-[#ecf1f7]">
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="rounded border border-[#c5d8ff] bg-[#eaf1ff] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#174cd6]">
                    {zh ? '推荐入口' : 'DEFAULT'}
                  </span>
                  <h3 className="text-sm font-semibold text-[#182635]">
                    {zh ? '首次接入智能体' : 'First-time Agent connection'}
                  </h3>
                </div>
                <p className="mt-1.5 text-sm leading-6 text-[#4a5a6b]">{t('guide.onboardCard')}</p>
              </div>
              <Link
                to="/guide/agent-onboard"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-[#1b56e8] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#1445c4]"
              >
                {zh ? '打开 Agent 自助接入' : 'Open Agent Onboard'}
                <ArrowRight size={14} />
              </Link>
            </div>
            <div className="grid gap-px border-t border-[#dbe3ed] bg-[#dbe3ed] sm:grid-cols-2">
              <a
                href="#existing-agent"
                className="flex items-center justify-between gap-2 bg-white px-5 py-3 text-xs text-[#4a5a6b] transition hover:bg-[#f2f6fb] hover:text-[#174cd6]"
              >
                <span>
                  {zh
                    ? '已有智能体重连或新增其他 Space 授权'
                    : 'Reconnect an existing Agent or grant more Spaces'}
                </span>
                <span className="font-mono text-[#1b56e8]">↓</span>
              </a>
              <Link
                to="/guide/obsidian"
                className="flex items-center justify-between gap-2 bg-white px-5 py-3 text-xs text-[#4a5a6b] transition hover:bg-[#f2f6fb] hover:text-[#174cd6]"
              >
                <span>
                  {zh ? '使用 Obsidian 插件同步本地笔记库' : 'Sync an Obsidian vault via Community Plugin'}
                </span>
                <span className="font-mono text-[#1b56e8]">→</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Section 2: Existing Agent Connection & Authorization */}
        <section id="existing-agent" className="scroll-mt-24 border-t border-[#dbe3ed] pt-10 pb-12">
          <header className="max-w-2xl">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? '02 / 已有智能体' : '02 / EXISTING AGENTS'}
            </p>
            <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-[#182635]">
              {zh ? '已有智能体的接入与授权' : 'Connect and authorize an existing Agent'}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#5a6978]">
              {zh
                ? '从原智能体详情页为其分配空间角色、生成十分钟有效的一次性网关指令，并在活动记录中核对真实调用。'
                : 'Assign Space roles from the existing Agent detail page, generate a single-use 10-minute gateway prompt, and verify MCP calls in the activity log.'}
            </p>
          </header>

          <ol className="relative mt-8 ml-3 space-y-10 border-l border-[#dbe3ed] pl-6 sm:pl-7">
            {/* Step 1 */}
            <li className="relative">
              <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
                1
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '找到原智能体' : 'Find the original Agent'}
                </h3>
                <p className="mt-1.5 mb-4 text-sm leading-6 text-[#4a5a6b]">
                  {zh
                    ? '重新接入请打开原智能体的详情页。若要先建立智能体身份，也可以在列表选择「手动创建」，随后从该智能体的详情页接入。'
                    : 'To reconnect, open the original Agent’s details. To set up an identity in advance, choose “Create manually” from the list, then connect from that Agent’s details.'}
                </p>
                <figure>
                  <GuideScreenshot
                    src={guideScreenshot('agents', zh)}
                    heightClassName={zh ? 'h-52 sm:h-64' : 'h-auto'}
                    fit={zh ? 'cover' : 'contain'}
                    alt={zh ? 'Agent 列表页面' : 'Agent List Page'}
                    focus="top"
                  />
                  <figcaption className="mt-2 text-xs text-[#627284]">
                    {zh ? '从智能体列表打开对应的详情页' : 'Open the Agent’s details from the list'}
                  </figcaption>
                </figure>
              </div>
            </li>

            {/* Step 2 */}
            <li className="relative">
              <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
                2
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '选择 Space 与 Agent 角色' : 'Choose a Space and Agent role'}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[#4a5a6b]">
                  {zh
                    ? '只要你已加入 Space，就可以在 Space → Members → 添加成员中选择自己的 Agent，或在 Agent 的统一网关卡片中连接该 Space。受邀的编辑者和查看者也可以授权自己的 Agent；每个 Agent 都需要单独授权。'
                    : 'Once you have joined a Space, select your own Agent from Space → Members → Add member, or connect that Space from the Agent unified gateway card. Invited Editors and Viewers can also authorize their own Agents; each Agent needs an explicit grant.'}
                </p>
                <p className="mt-3 mb-4 rounded-lg bg-[#ecf1f7] px-4 py-3 text-[13px] leading-6 text-[#3d4d5e]">
                  {zh
                    ? '新授权默认使用你可授予的最高 Agent 角色：查看者对应 Reader，编辑者对应 Editor，管理员或所有者对应 Publisher。可以选择更低角色，不能高于这个上限，也不能替他人的 Agent 授权。'
                    : 'A new grant defaults to the highest Agent role you may assign: Viewer maps to Reader, Editor to Editor, and Admin or Owner to Publisher. You may choose a lower role, but cannot exceed that limit or authorize someone else’s Agent.'}
                </p>
                <figure>
                  <GuideScreenshot
                    src={guideScreenshot('members', zh)}
                    heightClassName={zh ? 'h-52 sm:h-64' : 'h-auto'}
                    fit={zh ? 'cover' : 'contain'}
                    alt={zh ? 'Space Members 页面' : 'Space Members Page'}
                  />
                  <figcaption className="mt-2 text-xs text-[#627284]">
                    {zh
                      ? 'Space Members 页面：为 Agent 选择统一访问角色'
                      : 'Space Members page: assign one unified access role to the Agent'}
                  </figcaption>
                </figure>
              </div>
            </li>

            {/* Step 3 */}
            <li className="relative">
              <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
                3
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '理解三个 Agent 角色' : 'Understand the three Agent roles'}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[#4a5a6b]">
                  {zh
                    ? '阅读者始终只读；编辑者和发布者都具备写入能力，在 Space 选择“无需审核”时可在已有权限范围内自动发布，“始终审核”时进入人工审核。Agent 不能执行人工审批或成员管理。'
                    : 'Reader is always read-only. Write-capable Editor and Publisher Agents may auto-publish within existing scopes when the Space uses No review; Always review sends writes to human review. Agents cannot approve reviews or manage members.'}
                </p>
                <div className="mt-4 grid gap-px overflow-hidden rounded-xl border border-[#dbe3ed] bg-[#dbe3ed] sm:grid-cols-3">
                  {roleSpecs.map((item) => (
                    <div key={item.role} className="bg-white p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#174cd6]">{item.role}</span>
                        <span className="text-[11px] text-[#627284]">{zh ? item.scopeZh : item.scopeEn}</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                        {zh ? item.descZh : item.descEn}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </li>

            {/* Step 4 */}
            <li className="relative">
              <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
                4
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '生成统一网关接入指令' : 'Generate gateway instructions'}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[#4a5a6b]">
                  {zh
                    ? '进入「智能体 → 目标 Agent → 访问权限 → AgentWiki 统一网关」，选择 Space 与 Agent 角色，再生成 10 分钟有效的一次性安装指令（onboard --code），点击「复制」完整复制后交给本地 Agent。连接兑换会在内部生成凭据，不会另行创建一套 API Key 授权。'
                    : 'Go to Agents → target Agent → Access → AgentWiki unified gateway, choose a Space and Agent role, then generate the one-time installation instructions (onboard --code, valid for 10 minutes). Copy the complete prompt and give it to your local Agent. Connection exchange creates the credential internally; there is no separate API-key authorization flow.'}
                </p>
                <p className="mt-3 rounded-lg border-l-2 border-[#d99b26] bg-[#fdf8ed] px-4 py-2.5 text-[13px] leading-6 text-[#5c4516]">
                  <strong className="font-semibold">{zh ? '注意：' : 'Note: '}</strong>
                  {zh
                    ? '不要单独改写指令中的端点、连接名或安装码。安装码是一次性的，授权仍由 AgentWiki 服务端控制。'
                    : 'Do not rewrite the endpoint, connection name, or installation code inside the prompt. The code is single-use; authorization remains controlled by AgentWiki.'}
                </p>
                <div className="mt-4">
                  <GatewayGuidePreview />
                </div>
              </div>
            </li>

            {/* Step 5 */}
            <li className="relative">
              <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
                5
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '把接入指令交给本地 Agent' : 'Give the instructions to your local Agent'}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[#4a5a6b]">
                  {zh
                    ? '把整段接入指令作为一条消息交给本地 Agent。AgentWiki 的接入方式不绑定具体产品，Codex、Claude Code、OpenCode 等 Agent 都使用同一套流程：由 Agent 自行配置 MCP、校验身份并调用工具。'
                    : 'Give the complete connection prompt to your local Agent as one message. AgentWiki is not tied to a specific product: Agents such as Codex, Claude Code, and OpenCode use the same flow to configure MCP, verify their identity, and call the tools themselves.'}
                </p>
                <p className="mt-3 mb-4 rounded-lg bg-[#ecf1f7] px-4 py-3 text-[13px] leading-6 text-[#3d4d5e]">
                  <strong className="font-semibold text-[#182635]">
                    {zh ? '以下以 OpenCode 为例：' : 'Example walkthrough: '}
                  </strong>
                  {zh
                    ? '示例中的 OpenCode 使用发布者角色；Space 选择“无需审核”时，具备写入能力的 Agent 可在已有权限范围内自动发布；“始终审核”时仍进入人工审核。'
                    : 'The illustrative Product Handbook example uses Publisher. In No review, a write-capable Agent may auto-publish within its existing scopes; Always review sends the page to human review.'}
                </p>
                <GuideScreenshot
                  src={guideScreenshot('publish', zh)}
                  heightClassName={zh ? 'h-52 sm:h-64' : 'h-auto'}
                  fit={zh ? 'cover' : 'contain'}
                  alt={zh ? 'OpenCode 发布页面过程' : 'Example Agent page publishing flow'}
                  focus="top"
                />
              </div>
            </li>

            {/* Step 6 */}
            <li className="relative">
              <span className="absolute -left-[37px] sm:-left-[41px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#c5d8ff] bg-[#eaf1ff] font-mono text-xs font-semibold text-[#174cd6]">
                6
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '确认 Agent 接入与页面发布结果' : 'Confirm Agent connection and page publishing'}
                </h3>
                <p className="mt-1.5 mb-4 text-sm leading-6 text-[#4a5a6b]">
                  {zh
                    ? '让智能体读取一篇有权限的已知页面，再到活动记录核对对应的 MCP 调用。下方 OpenCode 示例还展示了有写入权限时如何验证页面发布结果。'
                    : 'Ask the Agent to read a known page it can access, then check the activity log for the MCP call. The example below also shows how to verify publishing when the Agent has write access.'}
                </p>
                <div className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    <figure>
                      <figcaption className="mb-1.5 text-xs font-medium text-[#3d4d5e]">
                        {zh ? '1. OpenCode 返回接入和发布结果' : '1. The Agent reports connection and publishing success'}
                      </figcaption>
                      <GuideScreenshot
                        src={guideScreenshot('result', zh)}
                        fit={zh ? 'cover' : 'contain'}
                        alt={zh ? 'OpenCode 接入成功结果' : 'Example Agent connection and publishing result'}
                        focus="top"
                        heightClassName={zh ? 'h-44 sm:h-52' : 'h-auto'}
                      />
                    </figure>
                    <figure>
                      <figcaption className="mb-1.5 text-xs font-medium text-[#3d4d5e]">
                        {zh ? '2. AgentWiki 显示已发布页面及 Agent 来源' : '2. AgentWiki shows the published page and Agent provenance'}
                      </figcaption>
                      <GuideScreenshot
                        src={guideScreenshot('page', zh)}
                        fit={zh ? 'cover' : 'contain'}
                        alt={zh ? 'AgentWiki 已发布页面' : 'Published AgentWiki page'}
                        focus="top"
                        heightClassName={zh ? 'h-44 sm:h-52' : 'h-auto'}
                      />
                    </figure>
                  </div>
                  <figure>
                    <figcaption className="mb-1.5 text-xs font-medium text-[#3d4d5e]">
                      {zh ? '3. 活动记录保留完整 MCP 调用证据' : '3. The activity log preserves the MCP call evidence'}
                    </figcaption>
                    <GuideScreenshot
                      src={guideScreenshot('activity', zh)}
                      fit={zh ? 'cover' : 'contain'}
                      alt={zh ? 'AgentWiki MCP 活动记录' : 'AgentWiki MCP activity log'}
                      focus="top"
                      heightClassName={zh ? 'h-48 sm:h-56' : 'h-auto'}
                    />
                  </figure>
                </div>
              </div>
            </li>
          </ol>
        </section>

        {/* Section 3: Local Knowledge Sync */}
        <div className="pb-12">
          <LocalSyncGuideSection zh={zh} />
        </div>

        {/* Section 4: Permission Model */}
        <section id="permissions" className="scroll-mt-24 border-t border-[#dbe3ed] pt-10 pb-12">
          <header className="max-w-2xl">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? '04 / 权限治理' : '04 / PERMISSION MODEL'}
            </p>
            <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-[#182635]">
              {zh ? '权限模型' : 'Permission model'}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#4a5a6b]">
              {zh
                ? 'Agent 不会自动继承用户的 Space 访问权限。你需要为自己的 Agent 显式授权，且授权角色不能超过你在该 Space 中可授予的上限；授权完成后，这条 Agent 授权独立生效，用户后续降权不会自动改写它。接入凭据仅标识连接，Agent 的权限来自对应的 Space 授权。'
                : 'Agents do not automatically inherit a user’s Space access. Explicitly authorize your own Agent within the role limit allowed by your Space membership. After authorization, the Agent grant remains independent; a later change to the user’s role does not rewrite it automatically. The credential identifies the connection; the Agent’s permissions come from its Space grant.'}
            </p>
          </header>

          <div className="mt-5 overflow-hidden rounded-2xl border border-[#dbe3ed] bg-[#dbe3ed]">
            <div className="grid gap-px md:grid-cols-3">
              <div className="bg-white p-5">
                <div className="text-sm font-semibold text-[#182635]">
                  {zh ? '连接身份' : 'Connection Identity'}
                </div>
                <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                  {zh ? '只管理密钥、有效期与撤销状态，不保存任何空间权限字段。' : 'Tracks secret lifecycle and revocation only; stores no permission fields.'}
                </p>
                <p className="mt-2.5 font-mono text-[11px] font-medium text-[#1b56e8]">Credential → 1 identity</p>
              </div>
              <div className="bg-white p-5">
                <div className="text-sm font-semibold text-[#182635]">
                  {zh ? 'Space 授权角色' : 'Space Authorization Role'}
                </div>
                <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                  {zh ? '按空间逐一授予并实时校验，未授权空间对 Agent 不可见。' : 'Granted and checked per Space at request time; ungranted Spaces remain invisible.'}
                </p>
                <p className="mt-2.5 font-mono text-[11px] font-medium text-[#1b56e8]">Reader · Editor · Publisher</p>
              </div>
              <div className="bg-white p-5">
                <div className="text-sm font-semibold text-[#182635]">
                  {zh ? 'Space 发布策略' : 'Space Publishing Policy'}
                </div>
                <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                  {zh ? '决定写入是自动发布还是进入待审核队列；Agent 无人工审批权。' : 'Governs auto-publishing vs human review queue; Agents cannot approve reviews.'}
                </p>
                <p className="mt-2.5 font-mono text-[11px] font-medium text-[#1b56e8]">
                  {zh ? '无需审核 / 始终审核' : 'No review / Always review'}
                </p>
              </div>
            </div>
            <div className="border-t border-[#dbe3ed] bg-[#eaf1ff]/70 px-5 py-2.5 font-mono text-xs font-medium text-[#174cd6]">
              {zh
                ? '有效权限 = Space 授权角色 ∩ Space 策略 ∩ 领域安全规则'
                : 'Effective permission = Space authorization role ∩ Space policy ∩ domain safety rules'}
            </div>
          </div>
        </section>

        {/* Section 5: Workspace Capabilities */}
        <section id="capabilities" className="scroll-mt-24 border-t border-[#dbe3ed] pt-10 pb-10">
          <p className="font-mono text-xs font-semibold text-[#1b56e8]">
            {zh ? '05 / 工作台特性' : '05 / WORKSPACE CAPABILITIES'}
          </p>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-[#182635]">
            {zh ? '工作区能力' : 'Workspace capabilities'}
          </h2>

          <div className="mt-5 overflow-hidden rounded-2xl border border-[#dbe3ed] bg-[#dbe3ed]">
            {/* Full-width Markdown specification */}
            <div className="bg-white p-5">
              <h3 className="text-sm font-semibold text-[#182635]">{t('markdown.previewTitle')}</h3>
              <div className="mt-2 space-y-2 text-xs leading-6 text-[#4a5a6b] sm:text-sm">
                <p>{t('markdown.supportedSyntax')}</p>
                <p>{t('markdown.richSafety')}</p>
                <p>{t('markdown.checklistModes')}</p>
              </div>
            </div>

            {/* Balanced 3-column capability row */}
            <div className="grid gap-px border-t border-[#dbe3ed] sm:grid-cols-3">
              <div className="bg-white p-5">
                <h3 className="text-sm font-semibold text-[#182635]">
                  {zh ? '知识图谱' : 'Knowledge Graph'}
                </h3>
                <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                  {zh
                    ? '记录页面之间的引用与语义关联，每条关系附带来源页面、原文证据和置信度。'
                    : 'Tracks page references and semantic links, keeping source page, excerpt evidence, and confidence on each edge.'}
                </p>
              </div>
              <div className="bg-white p-5">
                <h3 className="text-sm font-semibold text-[#182635]">
                  {zh ? '语义搜索' : 'Semantic Search'}
                </h3>
                <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                  {zh
                    ? '结合关键词匹配与向量语义检索，支持按自然语言问题查找空间内的相关页面。'
                    : 'Combines keyword matching and vector retrieval so natural-language questions locate relevant pages in a Space.'}
                </p>
              </div>
              <div className="bg-white p-5">
                <h3 className="text-sm font-semibold text-[#182635]">
                  {zh ? '多人协作' : 'Collaboration'}
                </h3>
                <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">
                  {zh
                    ? '通过 WebSocket 同步在线编辑状态，每次保存写入版本历史，便于比对与恢复冲突。'
                    : 'Syncs editing presence over WebSocket and records saves in version history for safe diffing and conflict recovery.'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Editorial Next-Steps Footer */}
        <footer className="mt-4 flex flex-col gap-4 border-t border-[#dbe3ed] pt-8 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[#5a6978]">
            {zh ? '需要了解系统设计、MCP 网关分层或审核机制细节？' : 'Looking for architecture details, MCP gateway routing, or review rules?'}{' '}
            <Link to="/guide/docs" className="font-medium text-[#174cd6] underline underline-offset-4 hover:text-[#123ba8]">
              {zh ? '阅读架构与安全文档' : 'Read architecture & security docs'}
            </Link>
          </p>
          <Link
            to="/dashboard"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-[#1b56e8] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1445c4]"
          >
            {zh ? '进入工作台' : 'Open Dashboard'}
            <ArrowRight size={15} />
          </Link>
        </footer>
      </article>

      {/* Sticky On-Page Table of Contents (xl+) */}
      <aside className="hidden xl:sticky xl:top-20 xl:block xl:self-start">
        <nav
          aria-label={zh ? '本页目录' : 'On this page'}
          className="space-y-2.5"
        >
          <p className="text-xs font-medium text-[#6c7c8e]">
            {zh ? '本页内容' : 'On this page'}
          </p>
          <ul className="space-y-1 border-l border-[#dbe3ed] text-xs">
            {TOC_SECTIONS.map((item) => {
              const active = activeSection === item.id;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    onClick={() => setActiveSection(item.id)}
                    className={
                      '-ml-px block border-l-2 py-1 pl-3 transition-colors ' +
                      (active
                        ? 'border-[#1b56e8] font-medium text-[#174cd6]'
                        : 'border-transparent text-[#5a6978] hover:border-[#b9c8da] hover:text-[#182635]')
                    }
                  >
                    {zh ? item.zh : item.en}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </div>
  );
};
