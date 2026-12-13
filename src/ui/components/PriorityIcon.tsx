import { useEffect, useState } from 'react';
import { sanitizeImageUrl } from '../../core/adf/sanitize.ts';

export interface PriorityIconProps {
  name?: string;
  iconUrl?: string;
  size?: number;
  className?: string;
}

type PriorityLevel = 'highest' | 'high' | 'medium' | 'low' | 'lowest';

function classifyPriority(name?: string): PriorityLevel {
  const lower = (name ?? '').trim().toLowerCase();
  if (
    lower.includes('highest') ||
    lower.includes('blocker') ||
    lower.includes('critical') ||
    lower === 'p1' ||
    lower === 'sev1'
  ) {
    return 'highest';
  }
  if (lower.includes('high') || lower.includes('major') || lower === 'p2' || lower === 'sev2') {
    return 'high';
  }
  if (lower.includes('lowest') || lower.includes('trivial') || lower === 'p5') {
    return 'lowest';
  }
  if (lower.includes('low') || lower.includes('minor') || lower === 'p4') {
    return 'low';
  }
  return 'medium';
}

export function PriorityIcon({
  name,
  iconUrl,
  size = 16,
  className = '',
}: PriorityIconProps) {
  const safeUrl = sanitizeImageUrl(iconUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  const label = name || 'Medium';

  if (safeUrl && !imgFailed) {
    return (
      <img
        src={safeUrl}
        alt={`Priority: ${label}`}
        title={`Priority: ${label}`}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`inline-block shrink-0 object-contain ${className}`.trim()}
        style={{ width: size, height: size }}
      />
    );
  }

  const level = classifyPriority(name);

  return (
    <span
      role="img"
      aria-label={`Priority: ${label}`}
      title={`Priority: ${label}`}
      className={`inline-flex items-center justify-center shrink-0 ${className}`.trim()}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="block">
        {level === 'highest' && (
          <g
            fill="none"
            stroke="#CD1317"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3.5 7.5 8 3.25 12.5 7.5" />
            <path d="M3.5 12.25 8 8 12.5 12.25" />
          </g>
        )}
        {level === 'high' && (
          <path
            d="M3.5 10.25 8 5.75 12.5 10.25"
            fill="none"
            stroke="#E9493F"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {level === 'medium' && (
          <g fill="#E97F33">
            <rect x="3" y="5.25" width="10" height="2" rx="1" />
            <rect x="3" y="8.75" width="10" height="2" rx="1" />
          </g>
        )}
        {level === 'low' && (
          <path
            d="M3.5 5.75 8 10.25 12.5 5.75"
            fill="none"
            stroke="#0065FF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {level === 'lowest' && (
          <g
            fill="none"
            stroke="#2684FF"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3.5 3.75 8 8 12.5 3.75" />
            <path d="M3.5 8.5 8 12.75 12.5 8.5" />
          </g>
        )}
      </svg>
    </span>
  );
}
