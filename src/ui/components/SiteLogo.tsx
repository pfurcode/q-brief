import { useEffect, useState } from 'react';
import { sanitizeImageUrl } from '../../core/adf/sanitize.ts';

const SAFE_RASTER_DATA_URL_RE =
  /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,[A-Za-z0-9+/=]+$/i;

function resolveSafeLogoSrc(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (SAFE_RASTER_DATA_URL_RE.test(trimmed)) {
    return trimmed;
  }
  return sanitizeImageUrl(trimmed);
}

export interface SiteLogoProps {
  logoUrl?: string | null;
  siteTitle?: string;
  height?: number;
  maxWidth?: number;
  className?: string;
}

/**
 * Renders the connected Jira Cloud site / company logo (the org logo from Jira's
 * top-left navbar) while preserving its natural aspect ratio (square icon or wordmark).
 */
export function SiteLogo({
  logoUrl,
  siteTitle,
  height = 18,
  maxWidth = 64,
  className = '',
}: SiteLogoProps) {
  const safeSrc = resolveSafeLogoSrc(logoUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (!safeSrc || failed) {
    return null;
  }

  const label = siteTitle?.trim() || 'Jira site logo';

  return (
    <img
      src={safeSrc}
      alt={label}
      title={label}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`inline-block w-auto object-contain rounded-[3px] shrink-0 select-none ${className}`.trim()}
      style={{ height, maxWidth }}
    />
  );
}
