import { memo, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Check, Copy, ExternalLink, Link2 } from 'lucide-react';
import {
  DEFAULT_DISPLAY_OPTIONS,
  normalizeSiteUrl,
  type DisplayOptions,
  type IssueSummary,
} from '../../core/storage/schema.ts';
import { AdsIconButton } from './ads/index.ts';
import { Avatar } from './Avatar.tsx';
import { IssueTypeIcon } from './IssueTypeIcon.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { StatusLozenge } from './StatusLozenge.tsx';
import { Timestamp } from './Timestamp.tsx';
import { formatRelativeTime } from '../utils/dateFormat.ts';

export { formatRelativeTime };

export interface IssueRowProps {
  issue: IssueSummary;
  siteBaseUrl?: string;
  isUnread?: boolean;
  isSelected?: boolean;
  isFlashing?: boolean;
  displayOptions?: DisplayOptions;
  onContextMenu?: (issue: IssueSummary, event: MouseEvent<HTMLDivElement>) => void;
  onNotify?: (message: string, tone?: 'success' | 'info') => void;
  onClick?: (issue: IssueSummary) => void;
}

export function buildIssueUrl(siteBaseUrl: string | undefined, issueKey: string): string | null {
  if (!siteBaseUrl || !issueKey.trim()) return null;
  try {
    const origin = normalizeSiteUrl(siteBaseUrl);
    return `${origin}/browse/${encodeURIComponent(issueKey.trim())}`;
  } catch {
    return null;
  }
}

export const IssueRow = memo(function IssueRow({
  issue,
  siteBaseUrl,
  isUnread = false,
  isSelected = false,
  isFlashing = false,
  displayOptions = DEFAULT_DISPLAY_OPTIONS,
  onContextMenu,
  onNotify,
  onClick,
}: IssueRowProps) {
  const [copiedAction, setCopiedAction] = useState<'key' | 'link' | null>(null);
  const [dissolvingUnread, setDissolvingUnread] = useState(false);
  const prevUnreadRef = useRef(isUnread);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  // Dissolve unread dot smoothly when transitioning unread -> read
  useEffect(() => {
    if (prevUnreadRef.current && !isUnread) {
      setDissolvingUnread(true);
      const t = window.setTimeout(() => setDissolvingUnread(false), 220);
      prevUnreadRef.current = isUnread;
      return () => window.clearTimeout(t);
    }
    prevUnreadRef.current = isUnread;
    if (isUnread) {
      setDissolvingUnread(false);
    }
  }, [isUnread]);

  const issueUrl = buildIssueUrl(siteBaseUrl, issue.key);

  const flashCopied = (kind: 'key' | 'link') => {
    setCopiedAction(kind);
    onNotify?.(kind === 'key' ? `Copied ${issue.key}` : `Copied link to ${issue.key}`);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopiedAction(null);
    }, 1500);
  };

  const handleCopyKey = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(issue.key).then(() => flashCopied('key'));
  };

  const handleCopyLink = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!issueUrl) return;
    void navigator.clipboard.writeText(issueUrl).then(() => flashCopied('link'));
  };

  const handleOpenInJira = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!issueUrl) return;
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: issueUrl });
    } else {
      window.open(issueUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleRowKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick?.(issue);
    }
  };

  const assigneeName = issue.assignee?.displayName ?? 'Unassigned';

  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={isSelected ? 'true' : undefined}
      data-issue-row="true"
      data-issue-key={issue.key}
      onClick={() => onClick?.(issue)}
      onContextMenu={(e) => {
        if (onContextMenu) {
          e.preventDefault();
          onContextMenu(issue, e);
        }
      }}
      onKeyDown={handleRowKeyDown}
      className={`group relative flex flex-col gap-[3px] pl-[calc(var(--rail-inset)-3px)] pr-[var(--rail-inset)] py-1.5 border-b border-l-[3px] cursor-pointer transition-[background-color,border-color] duration-150 text-left w-full outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ds-border-focused)] ${
        isFlashing ? 'qbrief-row-flash ' : ''
      }${
        isSelected
          ? 'bg-[var(--ds-background-selected)] hover:bg-[var(--ds-background-selected-hovered)]'
          : 'hover:bg-[var(--ds-surface-hovered)]'
      }`}
      style={{
        borderBottomColor: 'var(--ds-border)',
        borderLeftColor: isSelected ? 'var(--ds-border-selected)' : 'transparent',
      }}
    >
      {/* Row 1: Unread Dot, Type, Key on left; Priority & Relative Updated on right */}
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1 min-w-0">
          {(isUnread || dissolvingUnread) && (
            <span
              aria-label={isUnread ? 'Unread' : undefined}
              aria-hidden={dissolvingUnread && !isUnread ? true : undefined}
              title={isUnread ? 'Unread' : undefined}
              data-dissolving={dissolvingUnread && !isUnread ? 'true' : undefined}
              className="qbrief-unread-dot rounded-full shrink-0"
              style={{ backgroundColor: 'var(--ds-background-brand-bold)' }}
            />
          )}
          <IssueTypeIcon name={issue.issueType.name} iconUrl={issue.issueType.iconUrl} size={15} />
          <span
            className="text-[12px] font-medium leading-none truncate tracking-tight"
            style={{ color: isSelected ? 'var(--ds-text-selected)' : 'var(--ds-link)' }}
          >
            {issue.key}
          </span>
        </div>

        {(displayOptions.listShowPriority || displayOptions.listShowUpdated) && (
          <div className="flex items-center gap-1.5 shrink-0">
            {displayOptions.listShowPriority && issue.priority && (
              <PriorityIcon
                name={issue.priority.name}
                iconUrl={issue.priority.iconUrl}
                size={13}
                className="shrink-0"
              />
            )}
            {displayOptions.listShowUpdated && issue.updated && (
              <Timestamp
                value={issue.updated}
                stopPropagation
                className="text-[11px] leading-none"
                style={{ color: 'var(--ds-text-subtlest)' }}
              />
            )}
          </div>
        )}
      </div>

      {/* Row 2: Summary (2-line clamp for quick-glance readability) */}
      <div
        className={`text-[12.5px] leading-[16px] line-clamp-2 break-words ${
          isUnread ? 'font-semibold' : 'font-medium'
        }`}
        title={issue.summary}
        style={{ color: 'var(--ds-text)' }}
      >
        {issue.summary}
      </div>

      {/* Row 3: Dedicated Status row */}
      {displayOptions.listShowStatus && (
        <div
          className={`flex items-center min-w-0 pt-0.5 ${
            !displayOptions.listShowAssignee
              ? `transition-[padding] group-hover:pr-[84px] group-focus-within:pr-[84px] ${
                  copiedAction ? 'pr-[84px]' : ''
                }`
              : ''
          }`}
        >
          <StatusLozenge
            name={issue.status.name}
            categoryKey={issue.status.categoryKey}
            size="compact"
            className="max-w-full"
          />
        </div>
      )}

      {/* Row 4: Assignee (hover quick actions dock to right without hiding timestamp or status) */}
      {displayOptions.listShowAssignee && (
        <div
          className={`flex items-center justify-between gap-1.5 min-h-[18px] text-[11px] leading-[15px] transition-[padding] group-hover:pr-[84px] group-focus-within:pr-[84px] ${
            copiedAction ? 'pr-[84px]' : ''
          }`}
          style={{ color: 'var(--ds-text-subtlest)' }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Avatar
              displayName={assigneeName}
              avatarUrl={issue.assignee?.avatarUrl}
              size="xsmall"
            />
            <span className="truncate">{assigneeName}</span>
          </div>
        </div>
      )}

      {/* Hover Quick Actions: anchored to bottom-right meta row so key, time, summary & status stay unobstructed */}
      <div
        data-pinned-visible={copiedAction ? 'true' : undefined}
        className="qbrief-hover-dock absolute right-1.5 bottom-1 flex items-center gap-0.5 rounded-[7px] p-0.5 border"
        style={{
          backgroundColor: 'var(--ds-surface-raised)',
          borderColor: 'var(--ds-border)',
          boxShadow: 'var(--ds-shadow-raised, 0 2px 6px rgba(9, 30, 66, 0.14))',
        }}
      >
        <AdsIconButton
          appearance="subtle"
          spacing="compact"
          tabIndex={-1}
          onClick={handleCopyKey}
          label={copiedAction === 'key' ? 'Copied key!' : `Copy key (${issue.key})`}
          icon={
            copiedAction === 'key' ? (
              <Check
                className="w-3.5 h-3.5 qbrief-check-pop"
                strokeWidth={2.2}
                style={{ color: 'var(--ds-icon-success)' }}
                aria-hidden="true"
              />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
            )
          }
        />

        {issueUrl && (
          <AdsIconButton
            appearance="subtle"
            spacing="compact"
            tabIndex={-1}
            onClick={handleCopyLink}
            label={copiedAction === 'link' ? 'Copied link!' : 'Copy link'}
            icon={
              copiedAction === 'link' ? (
                <Check
                  className="w-3.5 h-3.5 qbrief-check-pop"
                  strokeWidth={2.2}
                  style={{ color: 'var(--ds-icon-success)' }}
                  aria-hidden="true"
                />
              ) : (
                <Link2 className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
              )
            }
          />
        )}

        {issueUrl && (
          <>
            <span
              aria-hidden="true"
              className="w-px h-3.5 mx-0.5 shrink-0"
              style={{ backgroundColor: 'var(--ds-border)' }}
            />
            <AdsIconButton
              appearance="subtle"
              spacing="compact"
              tabIndex={-1}
              onClick={handleOpenInJira}
              label={`Open ${issue.key} in Jira`}
              icon={
                <ExternalLink
                  className="w-3.5 h-3.5"
                  strokeWidth={1.85}
                  style={{ color: 'var(--ds-icon-brand)' }}
                  aria-hidden="true"
                />
              }
            />
          </>
        )}
      </div>
    </div>
  );
});
