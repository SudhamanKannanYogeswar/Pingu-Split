import { useState } from 'react';
import { Friend } from '../types/pingu';

interface AvatarProps {
  friend?: Friend;
  src?: string;
  alt?: string;
  sizeClass?: string;
  className?: string;
}

export function Avatar({
  friend,
  src,
  alt,
  sizeClass = 'w-8 h-8',
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const imageSrc = src || friend?.avatarUrl;
  const label = alt || friend?.name || 'Friend';
  const initials = label
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (!imageSrc || failed) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-frost-blue text-on-frost-blue font-label text-xs font-bold flex items-center justify-center shrink-0 select-none ${className}`}
        aria-label={label}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={imageSrc}
      alt={label}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover shrink-0 ${className}`}
    />
  );
}
