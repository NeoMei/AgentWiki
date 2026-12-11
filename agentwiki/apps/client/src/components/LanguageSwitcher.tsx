import React from 'react';
import { Languages } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export const LanguageSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { language, toggleLanguage, t } = useLanguage();
  const nextLanguageLabel = language === 'zh-CN' ? t('language.english') : t('language.chinese');

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      className="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-[#dbe3ed] bg-white px-2.5 text-xs font-medium text-[#5a6978] transition-colors hover:border-[#c5d8ff] hover:bg-[#eaf1ff] hover:text-[#174cd6] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b56e8]/30"
      aria-label={t('language.switch')}
      title={t('language.switch')}
    >
      <Languages size={14} aria-hidden="true" />
      <span className={compact ? 'hidden sm:inline' : ''}>{nextLanguageLabel}</span>
    </button>
  );
};
