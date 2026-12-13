import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  CheckCheck,
  Copy,
  ExternalLink,
  Link2,
  UserCheck,
  UserMinus,
} from 'lucide-react';
import { formatMarkdownIssueLink } from '../../core/adf/sanitize.ts';
import { useI18n } from '../../core/i18n/index.tsx';
import type { CurrentUser, IssueSummary } from '../../core/storage/schema.ts';
import { buildIssueUrl } from './IssueRow.tsx';

export interface IssueContextMenuState {
  issue: IssueSummary;
  x: number;
  y: number;
}

export interface IssueContextMenuProps {
  menu: IssueContextMenuState | null;
  siteBaseUrl?: string;
  currentUser?: CurrentUser | null;
  isUnread: boolean;
  onClose: () => void;
  onNotify?: (message: string, tone?: 'success' | 'info') => void;
  onMarkRead?: (issue: IssueSummary) => void;
  onAssignToMe?: (issue: IssueSummary) => void;
  onUnassign?: (issue: IssueSummary) => void;
}

export function IssueContextMenu({
  menu,
  siteBaseUrl,
  currentUser,
  isUnread,
  onClose,
  onNotify,
  onMarkRead,
  onAssignToMe,
  onUnassign,
}: IssueContextMenuProps) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    const width = el?.offsetWidth ?? 200;
    const height = el?.offsetHeight ?? 240;
    const pad = 8;
    const left = Math.max(pad, Math.min(menu.x, window.innerWidth - width - pad));
    const top = Math.max(pad, Math.min(menu.y, window.innerHeight - height - pad));
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    // Focus first menu item on open for keyboard accessibility
    const firstItem = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    firstItem?.focus();

    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        previouslyFocused?.focus();
        return;
      }

      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        return;
      }

      const el = menuRef.current;
      if (!el) return;
      const items = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
      if (items.length === 0) return;

      e.preventDefault();
      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      let nextIdx = 0;

      if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = items.length - 1;
      } else if (e.key === 'ArrowDown') {
        nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
      } else if (e.key === 'ArrowUp') {
        nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
      }

      items[nextIdx]?.focus();
    };
    const handleScrollOrBlur = () => onClose();

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrBlur, true);
    window.addEventListener('blur', handleScrollOrBlur);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrBlur, true);
      window.removeEventListener('blur', handleScrollOrBlur);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const { issue } = menu;
  const issueUrl = buildIssueUrl(siteBaseUrl, issue.key);
  const canAssignToMe = Boolean(
    onAssignToMe && currentUser && issue.assignee?.accountId !== currentUser.accountId,
  );
  const canUnassign = Boolean(onUnassign && issue.assignee);

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  const openInJira = () => {
    if (!issueUrl) return;
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: issueUrl });
    } else {
      window.open(issueUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const itemClass =
    'w-full flex items-center gap-2 px-2.5 py-1.5 text-[12px] font-medium text-left border-0 bg-transparent cursor-pointer rounded-[3px] transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ds-border-focused)]';

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={t('contextMenu.ariaLabel', { key: issue.key })}
      onContextMenu={(e) => e.preventDefault()}
      className="qbrief-popover fixed z-50 w-[200px] p-1 rounded-[6px] border flex flex-col gap-0.5"
      style={{
        left: pos.left,
        top: pos.top,
        backgroundColor: 'var(--ds-surface-overlay, var(--ds-surface))',
        borderColor: 'var(--ds-border)',
        boxShadow: 'var(--ds-shadow-overlay, 0 8px 16px -4px rgba(9, 30, 66, 0.25))',
        color: 'var(--ds-text)',
      }}
    >
      <div
        className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide truncate"
        style={{ color: 'var(--ds-text-subtlest)' }}
      >
        {issue.key}
      </div>

      {issueUrl && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => run(openInJira)}
            className={itemClass}
            style={{ color: 'var(--ds-link)' }}
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t('common.openInJira')}</span>
          </button>

          <div className="my-0.5 border-t" style={{ borderColor: 'var(--ds-border)' }} />
        </>
      )}

      <button
        type="button"
        role="menuitem"
        onClick={() =>
          run(() =>
            void navigator.clipboard
              .writeText(issue.key)
              .then(() => onNotify?.(t('contextMenu.copiedKey', { key: issue.key }))),
          )
        }
        className={itemClass}
        style={{ color: 'var(--ds-text)' }}
      >
        <Copy className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-icon-subtle)' }} aria-hidden="true" />
        <span>{t('contextMenu.copyKey')}</span>
      </button>

      {issueUrl && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              run(() =>
                void navigator.clipboard
                  .writeText(issueUrl)
                  .then(() => onNotify?.(t('contextMenu.copiedLink', { key: issue.key }))),
              )
            }
            className={itemClass}
            style={{ color: 'var(--ds-text)' }}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-icon-subtle)' }} aria-hidden="true" />
            <span>{t('contextMenu.copyLink')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() =>
              run(() =>
                void navigator.clipboard
                  .writeText(formatMarkdownIssueLink(issue.key, issueUrl))
                  .then(() => onNotify?.(t('contextMenu.copiedMarkdown', { key: issue.key }))),
              )
            }
            className={itemClass}
            style={{ color: 'var(--ds-text)' }}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-icon-subtle)' }} aria-hidden="true" />
            <span>{t('contextMenu.copyMarkdown')}</span>
          </button>
        </>
      )}

      {(canAssignToMe || canUnassign || (isUnread && onMarkRead)) && (
        <div className="my-0.5 border-t" style={{ borderColor: 'var(--ds-border)' }} />
      )}

      {canAssignToMe && (
        <button
          type="button"
          role="menuitem"
          onClick={() => run(() => onAssignToMe?.(issue))}
          className={itemClass}
          style={{ color: 'var(--ds-text)' }}
        >
          <UserCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-icon-subtle)' }} aria-hidden="true" />
          <span>{t('detail.assignToMe')}</span>
        </button>
      )}

      {canUnassign && (
        <button
          type="button"
          role="menuitem"
          onClick={() => run(() => onUnassign?.(issue))}
          className={itemClass}
          style={{ color: 'var(--ds-text)' }}
        >
          <UserMinus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-icon-subtle)' }} aria-hidden="true" />
          <span>{t('contextMenu.unassign')}</span>
        </button>
      )}

      {isUnread && onMarkRead && (
        <button
          type="button"
          role="menuitem"
          onClick={() => run(() => onMarkRead(issue))}
          className={itemClass}
          style={{ color: 'var(--ds-text)' }}
        >
          <CheckCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-icon-subtle)' }} aria-hidden="true" />
          <span>{t('contextMenu.markAsRead')}</span>
        </button>
      )}
    </div>
  );
}
