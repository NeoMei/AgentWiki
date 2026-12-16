import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LOCAL_SYNC_VERSION } from '../../config/localSync';
import { useLanguage } from '../../context/LanguageContext';
import { buildOnboardPrompt, ONBOARD_CLIENTS, type OnboardClient } from './onboardPrompt';

export const OnboardPage: React.FC = () => {
  const { language, t } = useLanguage();
  const zh = language === 'zh-CN';
  const [client, setClient] = useState<OnboardClient>('generic');
  const [copiedPrompt, setCopiedPrompt] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const serverUrl = `${window.location.origin}/api`;
  const prompt = buildOnboardPrompt(zh, client, serverUrl);
  const copied = copiedPrompt === prompt;

  const copyPrompt = async () => {
    setCopyFailed(false);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(prompt);
      setCopiedPrompt(prompt);
    } catch {
      setCopyFailed(true);
    }
  };

  const steps = zh
    ? [
        ['准备环境', 'Agent 检查环境并启动接入。'],
        ['浏览器授权', '自动打开浏览器，在当前服务器登录并允许接入；未打开时提供链接。'],
        ['确认空间和权限', '按名称选择空间，确认账号、角色和配置位置。'],
        ['配置并允许工具', '导入或保存连接配置，在客户端允许 MCP 和工具调用。'],
        ['实际读取验证', '需要时重载或重启客户端并新建对话，再读取一篇已知页面。'],
      ]
    : [
        ['Prepare the environment', 'Your Agent checks the environment and starts setup.'],
        ['Authorize in your browser', 'Your browser opens automatically for sign-in and approval; a link is available if it cannot open.'],
        ['Confirm space and permissions', 'Choose a space by name and review the account, role, and configuration path.'],
        ['Configure and allow tools', 'Import or save the connection. Allow MCP and tool calls in your client.'],
        ['Verify a real page read', 'Reload or restart your client and start a new conversation when needed, then read a known page.'],
      ];

  return (
    <article className="min-w-0 max-w-3xl text-[#182635]">
      <header className="border-b border-[#dbe3ed] pb-8">
        <p className="font-mono text-xs font-semibold tracking-wide text-[#1b56e8]">
          {t('brand.fullName')} · LOCAL SYNC {LOCAL_SYNC_VERSION}
        </p>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[#182635] sm:text-3xl">
          {zh ? '连接你的 Agent' : 'Connect your Agent'}
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-[#4a5a6b]">{t('guide.onboardCard')}</p>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#5a6978]">
          {zh
            ? '重新接入请打开原智能体的详情页，在「访问权限」生成安装指令。'
            : 'To reconnect, open the original Agent’s details and generate installation instructions under Access.'}{' '}
          <Link to="/agents" className="font-medium text-[#174cd6] underline underline-offset-4 hover:text-[#123ba8]">
            {zh ? '前往智能体列表' : 'Go to Agents'}
          </Link>
        </p>
      </header>

      <section
        className="mt-8 rounded-2xl border border-[#dbe3ed] bg-white p-5 sm:p-6"
        aria-labelledby="agent-connect-title"
      >
        <h2 id="agent-connect-title" className="text-base font-semibold text-[#182635]">
          {zh ? '复制整段提示词到你的 Agent' : 'Copy the full prompt into your Agent'}
        </h2>
        <div
          className="mt-4 flex flex-wrap gap-1.5"
          role="group"
          aria-label={zh ? '选择客户端' : 'Choose a client'}
        >
          {ONBOARD_CLIENTS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={client === item.id}
              onClick={() => {
                setClient(item.id);
                setCopiedPrompt(null);
                setCopyFailed(false);
              }}
              className={`rounded-[9px] border px-3.5 py-1.5 text-xs font-medium transition ${
                client === item.id
                  ? 'border-[#c5d8ff] bg-[#eaf1ff] text-[#174cd6]'
                  : 'border-[#dbe3ed] bg-white text-[#4a5a6b] hover:bg-[#f7f9fc]'
              }`}
            >
              {zh && 'labelZh' in item ? item.labelZh : item.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-[#4a5a6b]">
          {client === 'generic'
            ? zh
              ? '先识别当前客户端，再使用对应的准备和配置方式；其他支持 MCP 的客户端使用标准配置导入。'
              : 'First identify the current client, then use its preparation and configuration steps. Other MCP clients use standard configuration import.'
            : zh
              ? '将为所选客户端写入 MCP 配置。请把提示词粘贴到该客户端，之后按提示允许工具并重载。'
              : 'Setup writes MCP configuration for the selected client. Paste the prompt into that client, then allow tools and reload as directed.'}
        </p>
        <button
          type="button"
          onClick={() => void copyPrompt()}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#1b56e8] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1445c4] sm:w-auto"
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {zh ? '复制提示词' : 'Copy prompt'}
        </button>
        {copied ? (
          <p role="status" className="mt-2 text-sm text-[#174cd6]">
            {zh ? '已复制，粘贴到所选客户端即可开始。' : 'Copied. Paste it into your selected client to begin.'}
          </p>
        ) : null}
        <p className="mt-3 text-xs leading-5 text-[#627284]">
          {zh
            ? '每一步都会保存进度。等待授权或操作中断后，可让 Agent 从同一会话继续。'
            : 'Progress is saved at every step. Ask your Agent to continue the same session after authorization or an interruption.'}
        </p>
        {copyFailed ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {zh
              ? '浏览器未允许复制，请展开下方全文并手动复制。'
              : 'Clipboard access was blocked. Expand the full prompt below and copy it manually.'}
          </p>
        ) : null}
        <details className="mt-4 border-t border-[#edf1f7] pt-4" open={copyFailed || undefined}>
          <summary className="cursor-pointer text-xs font-medium text-[#174cd6] hover:text-[#123ba8]">
            {zh ? '查看完整提示词' : 'View the full prompt'}
          </summary>
          <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[#dbe3ed] bg-[#f7f9fc] p-4 font-mono text-xs leading-6 text-[#3d4d5e]">
            {prompt}
          </pre>
        </details>
      </section>

      <ol className="mt-6 divide-y divide-[#dbe3ed] overflow-hidden rounded-2xl border border-[#dbe3ed] bg-white">
        {steps.map(([title, description], index) => (
          <li
            key={title}
            className="grid gap-1 px-5 py-4 sm:grid-cols-[2.5rem_11rem_1fr] sm:items-baseline sm:gap-4"
          >
            <span className="font-mono text-xs font-semibold text-[#1b56e8]">0{index + 1}</span>
            <h2 className="text-sm font-semibold text-[#182635]">{title}</h2>
            <p className="text-sm leading-6 text-[#5a6978]">{description}</p>
          </li>
        ))}
      </ol>

      <section className="mt-6 rounded-2xl border border-[#dbe3ed] bg-[#ecf1f7] p-5">
        <h2 className="text-sm font-semibold text-[#182635]">
          {zh ? '知识导入可以稍后进行' : 'Import knowledge later'}
        </h2>
        <p className="mt-1.5 text-sm leading-6 text-[#4a5a6b]">
          {zh
            ? '连接时无需提供本地目录。完成连接后，再选择需要整理的资料、检查预览并确认同步。'
            : 'No local folder is needed to connect. After setup, choose your sources, review a preview, and confirm synchronization separately.'}
        </p>
        <p className="mt-2.5 border-l-2 border-[#1b56e8] pl-3 text-xs leading-5 text-[#4a5a6b]">
          {zh
            ? '配置完成、网关检查通过和客户端实际读取成功会分别报告。'
            : 'Configuration, gateway checks, and successful reading in your client are reported separately.'}
        </p>
      </section>
    </article>
  );
};
