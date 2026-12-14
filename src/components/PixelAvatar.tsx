import { useState } from 'react';
import { CHARACTER_AVATARS, type AvatarId } from '../shared/types';

interface PixelAvatarProps {
  avatarId: AvatarId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PixelAvatarProps['size']>, string> = {
  xs: 'w-7 h-7 rounded-lg',
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-12 h-12 rounded-xl',
  lg: 'w-16 h-16 rounded-2xl',
  xl: 'w-24 h-24 rounded-2xl',
};

export function PixelAvatar({ avatarId, size = 'md', className = '' }: PixelAvatarProps) {
  const [failed, setFailed] = useState(false);
  const meta = CHARACTER_AVATARS.find((c) => c.id === avatarId) ?? CHARACTER_AVATARS[0];

  if (failed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} border-2 border-[#292524] flex items-center justify-center font-pixel font-bold text-white shrink-0 ${className}`}
        style={{ backgroundColor: meta.accentHex }}
        aria-label={meta.name}
      >
        {meta.name.slice(0, 2).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      src={meta.image}
      alt={meta.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} pixel-img object-cover border-2 border-[#292524] bg-[#FFFBF2] shrink-0 ${className}`}
    />
  );
}
