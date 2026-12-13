import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Check, ChevronRight, Copy, ExternalLink, GitBranch } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import type { IssueLinkEntry, LinkedIssueRef } from '../../core/api/jira.ts';
import { AdsIconButton } from './ads/index.ts';
import { Avatar } from './Avatar.tsx';
import { buildIssueUrl } from './IssueRow.tsx';
import { IssueTypeIcon } from './IssueTypeIcon.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { StatusLozenge } from './StatusLozenge.tsx';
import { Timestamp } from './Timestamp.tsx';
import { parseDateValue } from '../utils/dateFormat.ts';

export interface RelatedIssuesSectionProps {
  parent?: LinkedIssueRef | null;
  subtasks?: LinkedIssueRef[];
  childIssues?: LinkedIssueRef[];
  linkedIssues?: IssueLinkEntry[];
  siteBaseUrl?: string;
  onNavigateIssue?: (issueKey: string) => void;
}

interface RelatedIssueRowProps {
  issue: LinkedIssueRef;
  siteBaseUrl?: string;
  onNavigateIssue?: (issueKey: string) => void;
}

function RelatedIssueRow({ issue, siteBaseUrl, onNavigateIssue }: RelatedIssueRowProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const issueUrl = buildIssueUrl(siteBaseUrl, issue.key);
  const isDone = issue.status?.categoryKey === 'done';
  const hasAssigneeInfo = issue.assignee !== undefined;
  const assigneeName = issue.assignee?.displayName ?? 'Unassigned';
  const hasValidUpdated = Boolean(issue.updated && parseDateValue(issue.updated));
  const hasMetaRow = Boolean(hasAssigneeInfo || hasValidUpdated || issue.priority || issue.status);
  const hoverReserveClass = issueUrl
    ? `group-hover:pr-[60px] group-focus-within:pr-[60px] ${copied ? 'pr-[60px]' : ''}`
    : `group-hover:pr-[32px] group-focus-within:pr-[32px] ${copied ? 'pr-[32px]' : ''}`;

  const handleCopyKey = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(issue.key).then(() => {
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 1500);
    });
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
    if (e.key === 'Enter') {
      e.preventDefault();
      onNavigateIssue?.(issue.key);
    } else if (e.key === ' ') {
      e.preventDefault();
    }
  };

  const handleRowKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === ' ') {
      e.preventDefault();
      onNavigateIssue?.(issue.key);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onNavigateIssue?.(issue.key)}
      onKeyDown={handleRowKeyDown}
      onKeyUp={handleRowKeyUp}
      className="group relative w-full px-3 py-2 flex flex-col gap-1.5 text-left cursor-pointer transition-colors hover:bg-[var(--ds-surface-hovered)] outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ds-border-focused,#388bff)]"
    >
      {/* Row 1: Type icon, key, and full-width summary */}
      <div className="min-w-0 flex items-center gap-1.5">
        {issue.issueType && (
          <IssueTypeIcon
            name={issue.issueType.name}
            iconUrl={issue.issueType.iconUrl}
            size={15}
          />
        )}
        <span
          className={`text-[12px] font-medium leading-[16px] shrink-0 tracking-tight ${
            isDone ? 'line-through opacity-75' : ''
          }`}
          style={{ color: 'var(--ds-link)' }}
        >
          {issue.key}
        </span>
        <span
          className={`text-[12.5px] font-medium leading-[17px] truncate min-w-0 flex-1 ${
            isDone ? 'opacity-80' : ''
          }`}
          style={{ color: 'var(--ds-text)' }}
          title={issue.summary}
        >
          {issue.summary}
        </span>
      </div>

      {/* Row 2: Assignee & relative updated on left; Priority & Status lozenge on right */}
      {hasMetaRow && (
        <div
          className={`min-w-0 flex items-center justify-between gap-2 min-h-[20px] transition-[padding] ${hoverReserveClass}`}
        >
          <div className="min-w-0 flex items-center gap-1.5 text-[11.5px] leading-[16px]">
            {hasAssigneeInfo && (
              <div className="min-w-0 flex items-center gap-1.5">
                <Avatar
                  displayName={assigneeName}
                  avatarUrl={issue.assignee?.avatarUrl}
                  size="xsmall"
                />
                <span
                  className="truncate"
                  style={{
                    color: issue.assignee ? 'var(--ds-text-subtle)' : 'var(--ds-text-subtlest)',
                  }}
                  title={assigneeName}
                >
                  {assigneeName}
                </span>
              </div>
            )}
            {hasValidUpdated && (
              <>
                {hasAssigneeInfo && (
                  <span
                    aria-hidden="true"
                    className="shrink-0 select-none"
                    style={{ color: 'var(--ds-text-subtlest)' }}
                  >
                    ·
                  </span>
                )}
                <Timestamp
                  value={issue.updated}
                  stopPropagation
                  className="text-[11px] leading-none shrink-0"
                  style={{ color: 'var(--ds-text-subtlest)' }}
                />
              </>
            )}
          </div>

          {(issue.priority || issue.status) && (
            <div className="shrink-0 flex items-center gap-1.5">
              {issue.priority && (
                <PriorityIcon
                  name={issue.priority.name}
                  iconUrl={issue.priority.iconUrl}
                  size={13}
                />
              )}
              {issue.status && (
                <StatusLozenge
                  name={issue.status.name}
                  categoryKey={issue.status.categoryKey}
                  size="compact"
                  className="max-w-[140px]"
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* Hover quick actions — anchored to bottom-right so Row 1 summary stays unobstructed */}
      <div
        data-pinned-visible={copied ? 'true' : undefined}
        className={`qbrief-hover-dock absolute right-1.5 ${
          hasMetaRow ? 'bottom-1' : 'top-1/2 -translate-y-1/2'
        } flex items-center gap-0.5 rounded-[5px] p-0.5 border`}
        style={{
          backgroundColor: 'var(--ds-surface-raised)',
          borderColor: 'var(--ds-border)',
          boxShadow: 'var(--ds-shadow-raised, 0 2px 6px rgba(9, 30, 66, 0.14))',
        }}
      >
        <AdsIconButton
          appearance="subtle"
          spacing="compact"
          onClick={handleCopyKey}
          label={copied ? t('detail.copiedKey') : t('detail.copyKeyTitle', { key: issue.key })}
          icon={
            copied ? (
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
            onClick={handleOpenInJira}
            label={t('detail.openKeyInJira', { key: issue.key })}
            icon={
              <ExternalLink
                className="w-3.5 h-3.5"
                strokeWidth={1.85}
                style={{ color: 'var(--ds-icon-brand)' }}
                aria-hidden="true"
              />
            }
          />
        )}
      </div>
    </div>
  );
}

interface LinkedIssueGroup {
  key: string;
  label: string;
  entries: IssueLinkEntry[];
}

export function RelatedIssuesSection({
  parent,
  subtasks,
  childIssues,
  linkedIssues,
  siteBaseUrl,
  onNavigateIssue,
}: RelatedIssuesSectionProps) {
  const [open, setOpen] = useState(true);

  const hasChildIssuesProp = Boolean(childIssues && childIssues.length > 0);

  const mergedChildren = useMemo(() => {
    const byKey = new Map<string, LinkedIssueRef>();
    const addOrMerge = (item: LinkedIssueRef) => {
      const existing = byKey.get(item.key);
      if (!existing) {
        byKey.set(item.key, item);
      } else {
        byKey.set(item.key, {
          ...existing,
          ...item,
          status: item.status ?? existing.status,
          issueType: item.issueType ?? existing.issueType,
          priority: item.priority ?? existing.priority,
          assignee: item.assignee !== undefined ? item.assignee : existing.assignee,
          updated: item.updated ?? existing.updated,
        });
      }
    };
    for (const sub of subtasks ?? []) {
      addOrMerge(sub);
    }
    for (const child of childIssues ?? []) {
      addOrMerge(child);
    }
    return Array.from(byKey.values());
  }, [subtasks, childIssues]);

  const childProgress = useMemo(() => {
    const total = mergedChildren.length;
    if (total === 0) {
      return { total: 0, done: 0, inProgress: 0, donePct: 0, inProgressPct: 0 };
    }
    let done = 0;
    let inProgress = 0;
    for (const item of mergedChildren) {
      if (item.status?.categoryKey === 'done') {
        done += 1;
      } else if (item.status?.categoryKey === 'indeterminate') {
        inProgress += 1;
      }
    }
    return {
      total,
      done,
      inProgress,
      donePct: (done / total) * 100,
      inProgressPct: (inProgress / total) * 100,
    };
  }, [mergedChildren]);

  const linkedGroups = useMemo<LinkedIssueGroup[]>(() => {
    const groups: LinkedIssueGroup[] = [];
    const byKey = new Map<string, LinkedIssueGroup>();
    for (const entry of linkedIssues ?? []) {
      const rawLabel = entry.relation?.trim() || 'Relates to';
      const groupKey = rawLabel.toLowerCase();
      let group = byKey.get(groupKey);
      if (!group) {
        group = { key: groupKey, label: rawLabel, entries: [] };
        byKey.set(groupKey, group);
        groups.push(group);
      }
      group.entries.push(entry);
    }
    return groups;
  }, [linkedIssues]);

  const totalCount =
    (parent ? 1 : 0) + mergedChildren.length + (linkedIssues?.length ?? 0);

  if (totalCount === 0) {
    return null;
  }

  return (
    <section
      className="rounded-[3px] border overflow-hidden"
      style={{
        backgroundColor: 'var(--ds-surface)',
        borderColor: 'var(--ds-border)',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left border-0 bg-transparent cursor-pointer transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-2px]"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <GitBranch
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: 'var(--ds-icon-subtle)' }}
            aria-hidden="true"
          />
          <span
            className="text-[13px] font-semibold leading-[18px]"
            style={{ color: 'var(--ds-text)' }}
          >
            Related issues
          </span>
          <span
            className="px-1.5 py-0.5 rounded-full text-[11px] font-medium leading-none tabular-nums"
            style={{
              backgroundColor: 'var(--ds-background-neutral)',
              color: 'var(--ds-text-subtle)',
            }}
          >
            {totalCount}
          </span>
        </span>
        <ChevronRight
          data-open={open ? 'true' : undefined}
          className="qbrief-chevron w-3.5 h-3.5 block shrink-0"
          style={{ color: 'var(--ds-icon-subtle)' }}
          aria-hidden="true"
        />
      </button>

      <div className="qbrief-accordion" data-open={open ? 'true' : undefined}>
        <div className="qbrief-accordion-inner">
        <div
          className="border-t divide-y divide-[var(--ds-border,#091e4224)]"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          {/* Parent group */}
          {parent && (
            <div className="py-1">
              <div
                className="px-3 py-1 text-[11px] font-semibold leading-[14px]"
                style={{ color: 'var(--ds-text-subtlest)' }}
              >
                Parent
              </div>
              <RelatedIssueRow
                issue={parent}
                siteBaseUrl={siteBaseUrl}
                onNavigateIssue={onNavigateIssue}
              />
            </div>
          )}

          {/* Child issues / Subtasks group */}
          {mergedChildren.length > 0 && (
            <div className="py-1">
              <div className="px-3 py-1 flex items-center justify-between gap-2">
                <span
                  className="text-[11px] font-semibold leading-[14px]"
                  style={{ color: 'var(--ds-text-subtlest)' }}
                >
                  {hasChildIssuesProp ? 'Child issues' : 'Subtasks'}
                </span>
                <div
                  className="flex items-center gap-2 shrink-0"
                  title={`${childProgress.done} done, ${childProgress.inProgress} in progress, ${
                    childProgress.total - childProgress.done - childProgress.inProgress
                  } to do`}
                >
                  <span
                    className="text-[11px] leading-[14px] tabular-nums"
                    style={{ color: 'var(--ds-text-subtlest)' }}
                  >
                    {childProgress.done}/{childProgress.total} done
                  </span>
                  <div
                    role="progressbar"
                    aria-label={`${childProgress.done} of ${childProgress.total} done`}
                    aria-valuenow={childProgress.done}
                    aria-valuemin={0}
                    aria-valuemax={childProgress.total}
                    className="h-[4px] w-16 rounded-full overflow-hidden flex shrink-0"
                    style={{ backgroundColor: 'var(--ds-background-neutral)' }}
                  >
                    {childProgress.donePct > 0 && (
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${childProgress.donePct}%`,
                          backgroundColor: 'var(--ds-background-success-bold)',
                        }}
                      />
                    )}
                    {childProgress.inProgressPct > 0 && (
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${childProgress.inProgressPct}%`,
                          backgroundColor: 'var(--ds-background-information-bold)',
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>
              <ul className="list-none m-0 p-0 divide-y divide-[var(--ds-border,#091e4224)]">
                {mergedChildren.map((child) => (
                  <li key={`child-${child.key}`}>
                    <RelatedIssueRow
                      issue={child}
                      siteBaseUrl={siteBaseUrl}
                      onNavigateIssue={onNavigateIssue}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Linked issues grouped by relation */}
          {linkedGroups.length > 0 && (
            <div className="py-1 flex flex-col gap-1">
              {linkedGroups.map((group) => (
                <div key={group.key}>
                  <div
                    className="px-3 py-1 text-[11px] font-semibold leading-[14px]"
                    style={{ color: 'var(--ds-text-subtlest)' }}
                  >
                    {group.label} · {group.entries.length}
                  </div>
                  <ul className="list-none m-0 p-0 divide-y divide-[var(--ds-border,#091e4224)]">
                    {group.entries.map((entry) => (
                      <li key={entry.id}>
                        <RelatedIssueRow
                          issue={entry.issue}
                          siteBaseUrl={siteBaseUrl}
                          onNavigateIssue={onNavigateIssue}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
        </div>
      </div>
    </section>
  );
}
