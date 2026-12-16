import { NativeSelect } from '../../components/NativeSelect';
import React from 'react';
import { ExternalLink } from 'lucide-react';
import { AGENT_ACCESS_ROLES } from '@neomei/agentwiki-sync-protocol';
import { LOCAL_SYNC_PACKAGE_NAME, LOCAL_SYNC_PACKAGE_URL, LOCAL_SYNC_VERSION } from '../../config/localSync';
import { useLanguage } from '../../context/LanguageContext';

export const GatewayGuidePreview: React.FC = () => {
  const { language, t } = useLanguage();
  const zh = language === 'zh-CN';

  return (
    <div
      data-testid="gateway-guide-preview"
      className="rounded-xl border border-[#dbe3ed] bg-white p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#182635]">{t('agent.localSync.title')}</h4>
        <span className="rounded bg-[#eaf1ff] px-2 py-0.5 text-[11px] font-medium text-[#174cd6]">
          {zh ? '界面示意（只读）' : 'Read-only UI preview'}
        </span>
      </div>
      <p className="mt-1.5 text-xs leading-5 text-[#5a6978]">{t('agent.localSync.description')}</p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#dbe3ed] bg-[#f7f9fc] px-3 py-2">
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-medium text-[#182635]">{LOCAL_SYNC_PACKAGE_NAME}</p>
          <p className="text-[11px] text-[#5a6978]">
            {t('agent.localSync.version', { version: LOCAL_SYNC_VERSION })}
          </p>
        </div>
        <a
          href={LOCAL_SYNC_PACKAGE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-[#174cd6] hover:text-[#123ba8] hover:underline"
        >
          <ExternalLink size={12} /> {t('agent.localSync.npmLink')}
        </a>
      </div>

      <p className="mt-2 text-xs text-[#627284]">{t('agent.localSync.supportedClients')}</p>

      <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-[#3d4d5e]">
          Space
          <NativeSelect aria-label="Space" disabled className="mt-1 w-full">
            <option>{zh ? '选择 Space' : 'Choose a Space'}</option>
          </NativeSelect>
        </label>
        <label className="text-xs font-medium text-[#3d4d5e]">
          {zh ? 'Agent 角色' : 'Agent role'}
          <NativeSelect aria-label={zh ? 'Agent 角色' : 'Agent role'} disabled className="mt-1 w-full">
            {AGENT_ACCESS_ROLES.map((role) => (
              <option key={role} value={role}>
                {role === 'reader' ? 'Reader' : role === 'editor' ? 'Editor' : 'Publisher'}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>

      <p className="mt-3 text-xs leading-5 text-[#5a6978]">
        {zh
          ? 'Reader 始终只读；Space 选择“无需审核”时，具备写入能力的 Editor 和 Publisher Agent 可在已有权限范围内自动发布；选择“始终审核”时进入人工审核。Agent 不能执行人工审批或成员管理。'
          : 'Reader is always read-only; in No review, write-capable Editor and Publisher Agents may auto-publish within existing scopes. Agents cannot approve reviews or manage members.'}
      </p>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1f7] pt-3">
        <button
          type="button"
          disabled
          className="h-8 rounded-[9px] bg-[#1b56e8] px-3.5 text-xs font-medium text-white disabled:opacity-45"
        >
          {t('agent.localSync.generate')}
        </button>
        <a
          href="/guide"
          className="inline-flex items-center gap-1 text-xs font-medium text-[#174cd6] hover:text-[#123ba8] hover:underline"
        >
          <ExternalLink size={12} /> {t('agent.localSync.learnMore')}
        </a>
      </div>
      <p className="mt-2 text-xs text-[#627284]">{t('agent.localSync.installOnly')}</p>
    </div>
  );
};
