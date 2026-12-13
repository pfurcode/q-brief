import { useEffect, useState } from 'react';
import { sanitizeImageUrl } from '../../core/adf/sanitize.ts';

export type AvatarSize = 'xsmall' | 'small' | 20 | 24 | 28;

export interface AvatarProps {
  displayName: string;
  avatarUrl?: string;
  size?: AvatarSize;
  className?: string;
}

const AVATAR_PALETTE: { bg: string; fg: string }[] = [
  {
    bg: 'var(--ds-background-accent-blue-subtlest, #e9f2ff)',
    fg: 'var(--ds-text-accent-blue, #0055cc)',
  },
  {
    bg: 'var(--ds-background-accent-teal-subtlest, #e7f9ff)',
    fg: 'var(--ds-text-accent-teal, #206a83)',
  },
  {
    bg: 'var(--ds-background-accent-green-subtlest, #dcfff1)',
    fg: 'var(--ds-text-accent-green, #216e4e)',
  },
  {
    bg: 'var(--ds-background-accent-purple-subtlest, #f3f0ff)',
    fg: 'var(--ds-text-accent-purple, #5e4db2)',
  },
  {
    bg: 'var(--ds-background-accent-orange-subtlest, #fff3eb)',
    fg: 'var(--ds-text-accent-orange, #a54800)',
  },
  {
    bg: 'var(--ds-background-accent-magenta-subtlest, #ffecf8)',
    fg: 'var(--ds-text-accent-magenta, #943d73)',
  },
];

function resolvePixelSize(size: AvatarSize): 20 | 24 | 28 {
  if (size === 28) return 28;
  if (size === 'small' || size === 24) return 24;
  return 20;
}

function getInitials(displayName: string): string {
  const trimmed = displayName.trim();
  if (!trimmed || trimmed.toLowerCase() === 'unassigned') {
    return '?';
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function Avatar({
  displayName,
  avatarUrl,
  size = 'xsmall',
  className = '',
}: AvatarProps) {
  const safeUrl = sanitizeImageUrl(avatarUrl) ?? undefined;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  const px = resolvePixelSize(size);
  const fontSize = px >= 28 ? 11 : px >= 24 ? 10 : 9;

  if (safeUrl && !imgFailed) {
    return (
      <img
        src={safeUrl}
        alt={displayName}
        title={displayName}
        width={px}
        height={px}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`inline-block rounded-full object-cover shrink-0 ${className}`.trim()}
        style={{ width: px, height: px }}
      />
    );
  }

  const isUnassigned = !displayName.trim() || displayName.trim().toLowerCase() === 'unassigned';
  const colors = isUnassigned
    ? {
        bg: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.06))',
        fg: 'var(--ds-text-subtlest, #626f86)',
      }
    : AVATAR_PALETTE[hashString(displayName) % AVATAR_PALETTE.length];

  return (
    <span
      role="img"
      aria-label={displayName}
      title={displayName}
      className={`inline-flex items-center justify-center rounded-full font-semibold uppercase select-none shrink-0 leading-none ${className}`.trim()}
      style={{
        width: px,
        height: px,
        fontSize,
        backgroundColor: colors.bg,
        color: colors.fg,
      }}
    >
      {getInitials(displayName)}
    </span>
  );
}
