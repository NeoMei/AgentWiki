import React, { useEffect, useState } from 'react';

export interface AvatarPreset {
  id: 'blue' | 'indigo' | 'violet' | 'emerald' | 'teal' | 'amber' | 'rose' | 'slate';
  value: `preset:${AvatarPreset['id']}`;
  labelZh: string;
  labelEn: string;
  className: string;
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  {
    id: 'blue',
    value: 'preset:blue',
    labelZh: '晴空蓝',
    labelEn: 'Sky Blue',
    className: 'bg-gradient-to-br from-blue-500 to-blue-700 text-white',
  },
  {
    id: 'indigo',
    value: 'preset:indigo',
    labelZh: '深海靛',
    labelEn: 'Indigo',
    className: 'bg-gradient-to-br from-indigo-500 to-violet-700 text-white',
  },
  {
    id: 'violet',
    value: 'preset:violet',
    labelZh: '星云紫',
    labelEn: 'Violet',
    className: 'bg-gradient-to-br from-violet-500 to-purple-700 text-white',
  },
  {
    id: 'emerald',
    value: 'preset:emerald',
    labelZh: '森系绿',
    labelEn: 'Emerald',
    className: 'bg-gradient-to-br from-emerald-500 to-teal-700 text-white',
  },
  {
    id: 'teal',
    value: 'preset:teal',
    labelZh: '青碧色',
    labelEn: 'Teal',
    className: 'bg-gradient-to-br from-teal-500 to-cyan-700 text-white',
  },
  {
    id: 'amber',
    value: 'preset:amber',
    labelZh: '暖阳橙',
    labelEn: 'Amber',
    className: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white',
  },
  {
    id: 'rose',
    value: 'preset:rose',
    labelZh: '绯红粉',
    labelEn: 'Rose',
    className: 'bg-gradient-to-br from-rose-500 to-pink-700 text-white',
  },
  {
    id: 'slate',
    value: 'preset:slate',
    labelZh: '石墨灰',
    labelEn: 'Slate',
    className: 'bg-gradient-to-br from-slate-600 to-slate-800 text-white',
  },
] as const;

const SAFE_AVATAR_DATA_URL_PATTERN = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;

export function isSafeAvatarImageUrl(value?: string | null): value is string {
  return typeof value === 'string' && SAFE_AVATAR_DATA_URL_PATTERN.test(value);
}

export function getAvatarPreset(value?: string | null): AvatarPreset | undefined {
  if (typeof value !== 'string') return undefined;
  return AVATAR_PRESETS.find((preset) => preset.value === value);
}

export interface UserAvatarProps {
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const sizeClasses = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-16 w-16 text-2xl',
  xl: 'h-24 w-24 text-3xl',
} as const;

export function userInitials(name?: string | null, email?: string | null): string {
  const value = (name || email || '?').trim();
  const parts = value.split(/\s+/u).filter(Boolean);
  if (parts.length > 1) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return value.slice(0, 2).toUpperCase();
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  email,
  avatarUrl,
  size = 'md',
  className = '',
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [avatarUrl]);

  const showImage = !imageFailed && isSafeAvatarImageUrl(avatarUrl);
  const preset = !showImage ? getAvatarPreset(avatarUrl) : undefined;
  const surfaceClass = preset ? preset.className : 'bg-blue-100 text-blue-700';

  if (showImage) {
    return (
      <img
        src={avatarUrl}
        alt={name || email || 'User avatar'}
        onError={() => setImageFailed(true)}
        className={`${sizeClasses[size]} shrink-0 rounded-full object-cover ring-1 ring-black/5 ${className}`.trim()}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      data-avatar-preset={preset?.id || 'default'}
      className={`${sizeClasses[size]} shrink-0 rounded-full ${surfaceClass} font-semibold flex items-center justify-center select-none ${className}`.trim()}
    >
      {userInitials(name, email)}
    </div>
  );
};
