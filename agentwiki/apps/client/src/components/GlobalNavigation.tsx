import React from 'react';
import { BookOpen, Home, LayoutDashboard } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export interface GlobalNavigationProps {
  density?: 'public' | 'workspace';
}

export const GlobalNavigation: React.FC<GlobalNavigationProps> = ({ density = 'public' }) => {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { pathname, search } = useLocation();
  const workspaceIntent = pathname === '/' && new URLSearchParams(search).get('intent') === 'workspace';
  const isWorkspace = density === 'workspace';
  const labelClass = isWorkspace ? 'hidden xl:inline' : 'hidden sm:inline';
  const iconClass = isWorkspace ? 'shrink-0' : 'shrink-0 sm:hidden';

  const items = [
    { label: t('nav.home'), to: '/', active: pathname === '/' && !workspaceIntent, icon: Home },
    { label: t('nav.guide'), to: '/guide', active: pathname.startsWith('/guide'), icon: BookOpen },
    {
      label: t('nav.dashboard'),
      to: token ? '/dashboard' : '/?intent=workspace#login',
      active: pathname === '/dashboard' || workspaceIntent,
      icon: LayoutDashboard,
    },
  ];

  return (
    <div aria-label={t('nav.primary')} role="navigation" className="flex items-center gap-1">
      {items.map(({ label, to, active, icon: Icon }) => (
        <Link
          key={label}
          to={to}
          aria-label={label}
          aria-current={active ? 'page' : undefined}
          title={label}
          className={`inline-flex h-8 items-center gap-1.5 rounded-[9px] px-3 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b56e8]/30 ${
            active
              ? 'bg-[#eaf1ff] font-medium text-[#174cd6]'
              : 'text-[#5a6978] hover:bg-[#edf2f8] hover:text-[#182635]'
          }`}
        >
          <Icon size={16} aria-hidden="true" className={iconClass} />
          <span className={labelClass}>{label}</span>
        </Link>
      ))}
    </div>
  );
};
