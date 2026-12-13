import { useEffect, useState } from 'react';
import { sanitizeImageUrl } from '../../core/adf/sanitize.ts';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';

export interface ProjectLogoProps {
  projectKey: string;
  projectName?: string;
  avatarUrl?: string;
  size?: number;
  className?: string;
}

const PROJECT_PALETTE: { bg: string; fg: string }[] = [
  {
    bg: 'var(--ds-background-accent-blue-subtlest, #e9f2ff)',
    fg: 'var(--ds-text-accent-blue, #0055cc)',
  },
  {
    bg: 'var(--ds-background-accent-purple-subtlest, #f3f0ff)',
    fg: 'var(--ds-text-accent-purple, #5e4db2)',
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
    bg: 'var(--ds-background-accent-orange-subtlest, #fff3eb)',
    fg: 'var(--ds-text-accent-orange, #a54800)',
  },
  {
    bg: 'var(--ds-background-accent-magenta-subtlest, #ffecf8)',
    fg: 'var(--ds-text-accent-magenta, #943d73)',
  },
];

// In-memory cache of authenticated data URLs (null = confirmed unavailable)
const authLogoCache = new Map<string, string | null>();
const authLogoInflight = new Map<string, Promise<string | null>>();

function hashKey(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function buildAuthenticatedAvatarUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.pathname.includes('/universal_avatar/') &&
      !parsed.searchParams.has('format')
    ) {
      parsed.searchParams.set('format', 'png');
      return parsed.toString();
    }
  } catch {
    // ignore
  }
  return rawUrl;
}

function fetchAuthenticatedLogo(rawUrl: string): Promise<string | null> {
  if (authLogoCache.has(rawUrl)) {
    return Promise.resolve(authLogoCache.get(rawUrl) ?? null);
  }
  const existing = authLogoInflight.get(rawUrl);
  if (existing) {
    return existing;
  }
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    return Promise.resolve(null);
  }

  const req = sendRuntimeMessage<{ dataUrl: string }>({
    type: 'FETCH_ATTACHMENT_PREVIEW',
    url: buildAuthenticatedAvatarUrl(rawUrl),
    mimeType: 'image/png',
  })
    .then((res) => {
      const dataUrl = res.ok && res.data?.dataUrl ? res.data.dataUrl : null;
      authLogoCache.set(rawUrl, dataUrl);
      return dataUrl;
    })
    .catch(() => {
      authLogoCache.set(rawUrl, null);
      return null;
    })
    .finally(() => {
      authLogoInflight.delete(rawUrl);
    });

  authLogoInflight.set(rawUrl, req);
  return req;
}

export function ProjectLogo({
  projectKey,
  projectName,
  avatarUrl,
  size = 18,
  className = '',
}: ProjectLogoProps) {
  const safeUrl = sanitizeImageUrl(avatarUrl) ?? undefined;
  const cachedAuth = safeUrl ? authLogoCache.get(safeUrl) : undefined;

  const [imgSrc, setImgSrc] = useState<string | undefined>(
    cachedAuth ? cachedAuth : safeUrl,
  );
  const [failed, setFailed] = useState<boolean>(cachedAuth === null || !safeUrl);
  const [triedAuth, setTriedAuth] = useState<boolean>(cachedAuth !== undefined);

  useEffect(() => {
    if (!safeUrl) {
      setImgSrc(undefined);
      setFailed(true);
      setTriedAuth(false);
      return;
    }
    const cached = authLogoCache.get(safeUrl);
    if (cached === null) {
      setImgSrc(undefined);
      setFailed(true);
      setTriedAuth(true);
    } else if (typeof cached === 'string') {
      setImgSrc(cached);
      setFailed(false);
      setTriedAuth(true);
    } else {
      setImgSrc(safeUrl);
      setFailed(false);
      setTriedAuth(false);
    }
  }, [safeUrl]);

  const cleanKey = projectKey.trim().toUpperCase();
  const label = projectName?.trim()
    ? `${projectName.trim()} (${cleanKey})`
    : cleanKey || 'Project';
  const radiusClass = size >= 22 ? 'rounded-[5px]' : 'rounded-[4px]';

  const handleImgError = () => {
    if (safeUrl && !triedAuth) {
      setTriedAuth(true);
      void fetchAuthenticatedLogo(safeUrl).then((dataUrl) => {
        if (dataUrl) {
          setImgSrc(dataUrl);
          setFailed(false);
        } else {
          setFailed(true);
        }
      });
      return;
    }
    setFailed(true);
  };

  if (imgSrc && !failed) {
    return (
      <img
        src={imgSrc}
        alt={label}
        title={label}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={handleImgError}
        className={`inline-block ${radiusClass} object-cover shrink-0 ${className}`.trim()}
        style={{ width: size, height: size }}
      />
    );
  }

  const monogram = (cleanKey || '?').slice(0, 2);
  const colors = PROJECT_PALETTE[hashKey(cleanKey || 'P') % PROJECT_PALETTE.length];
  const fontSize = size >= 24 ? 10 : size >= 18 ? 8.5 : 7.5;

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center ${radiusClass} font-bold uppercase select-none shrink-0 leading-none tracking-tight ${className}`.trim()}
      style={{
        width: size,
        height: size,
        fontSize,
        backgroundColor: colors.bg,
        color: colors.fg,
      }}
    >
      {monogram}
    </span>
  );
}
