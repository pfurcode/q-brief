import { useEffect, useState } from 'react';
import { sanitizeImageUrl } from '../../core/adf/sanitize.ts';

export interface IssueTypeIconProps {
  name: string;
  iconUrl?: string;
  size?: number;
  className?: string;
}

type IssueTypeKind = 'bug' | 'story' | 'epic' | 'incident' | 'subtask' | 'task' | 'generic';

function classifyIssueType(name: string): IssueTypeKind {
  const lower = name.trim().toLowerCase();
  if (!lower || lower === 'issue') {
    return 'generic';
  }
  if (lower.includes('bug') || lower.includes('defect') || lower.includes('problem')) {
    return 'bug';
  }
  if (lower.includes('epic')) {
    return 'epic';
  }
  if (lower.includes('story') || lower.includes('feature')) {
    return 'story';
  }
  if (
    lower.includes('incident') ||
    lower.includes('service') ||
    lower.includes('support') ||
    lower.includes('request') ||
    lower.includes('change') ||
    lower.includes('outage')
  ) {
    return 'incident';
  }
  if (lower.includes('sub-task') || lower.includes('subtask')) {
    return 'subtask';
  }
  return 'task';
}

const BADGE_COLORS: Record<IssueTypeKind, string> = {
  bug: '#E5493A',
  story: '#63BA3C',
  epic: '#904EE2',
  incident: '#E97F33',
  subtask: '#4BADE8',
  task: '#4BADE8',
  generic: '#626F86',
};

function renderGlyph(kind: IssueTypeKind) {
  switch (kind) {
    case 'bug':
      return <circle cx="8" cy="8" r="3" fill="#FFFFFF" />;
    case 'story':
      return (
        <path
          d="M5.25 3.75h5.5a.5.5 0 0 1 .5.5v8l-3.25-2-3.25 2v-8a.5.5 0 0 1 .5-.5Z"
          fill="#FFFFFF"
        />
      );
    case 'epic':
      return <path d="M9.1 2.75 4.75 8.5h3.1l-.95 4.75L11.25 7.5h-3.1l.95-4.75Z" fill="#FFFFFF" />;
    case 'incident':
      return (
        <>
          <rect x="7.25" y="4" width="1.5" height="4.8" rx="0.75" fill="#FFFFFF" />
          <circle cx="8" cy="11.1" r="0.95" fill="#FFFFFF" />
        </>
      );
    case 'subtask':
      return (
        <>
          <rect
            x="4"
            y="4"
            width="4.5"
            height="4.5"
            rx="1"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.4"
          />
          <rect
            x="7.5"
            y="7.5"
            width="4.5"
            height="4.5"
            rx="1"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.4"
          />
        </>
      );
    case 'generic':
      return <rect x="5" y="5" width="6" height="6" rx="1.5" fill="#FFFFFF" fillOpacity={0.9} />;
    case 'task':
    default:
      return (
        <path
          d="M4.5 8.2 6.9 10.6 11.7 5.5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
  }
}

export function IssueTypeIcon({
  name,
  iconUrl,
  size = 16,
  className = '',
}: IssueTypeIconProps) {
  const safeUrl = sanitizeImageUrl(iconUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  if (safeUrl && !imgFailed) {
    return (
      <img
        src={safeUrl}
        alt={name}
        title={name}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`inline-block shrink-0 rounded-[3px] object-contain ${className}`.trim()}
        style={{ width: size, height: size }}
      />
    );
  }

  const kind = classifyIssueType(name);
  const bg = BADGE_COLORS[kind];

  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className={`inline-flex items-center justify-center shrink-0 rounded-[3px] ${className}`.trim()}
      style={{ width: size, height: size, backgroundColor: bg }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="block"
      >
        {renderGlyph(kind)}
      </svg>
    </span>
  );
}
