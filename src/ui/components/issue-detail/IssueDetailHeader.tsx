import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Link2,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
} from 'lucide-react';
import { useI18n } from '../../../core/i18n/index.tsx';
import type { IssueSummary } from '../../../core/storage/schema.ts';
import { AdsButton, AdsIconButton } from '../ads/index.ts';
import { IssueTypeIcon } from '../IssueTypeIcon.tsx';

export interface IssueDetailHeaderProps {
  issueKey: string;
  activeIssue: IssueSummary | null;
  isJsmTicket: boolean;
  issueUrl: string | null;
  loading: boolean;
  copiedAction: 'key' | 'link' | null;
  summarySticky: boolean;
  showBackButton: boolean;
  showOpenButton: boolean;
  railCollapsed: boolean;
  backLabel?: string;
  onToggleRail?: () => void;
  onBack: () => void;
  onCopyKey: () => void;
  onCopyLink: () => void;
  onRefresh: () => void;
  onOpenInJira: () => void;
  onScrollToTop: () => void;
  watchers?: { watchCount: number; isWatching: boolean } | null;
  togglingWatch?: boolean;
  onToggleWatch?: () => void;
}

export function IssueDetailHeader({
  issueKey,
  activeIssue,
  isJsmTicket,
  issueUrl,
  loading,
  copiedAction,
  summarySticky,
  showBackButton,
  showOpenButton,
  railCollapsed,
  backLabel,
  onToggleRail,
  onBack,
  onCopyKey,
  onCopyLink,
  onRefresh,
  onOpenInJira,
  onScrollToTop,
  watchers,
  togglingWatch = false,
  onToggleWatch,
}: IssueDetailHeaderProps) {
  const { t } = useI18n();

  return (
    <header
      className="ads-sticky-header h-[46px] flex items-center justify-between gap-2 px-[var(--ticket-inset)] border-b shrink-0 relative z-10"
      style={{
        borderColor: 'var(--ds-border)',
      }}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {onToggleRail && (
          <>
            <AdsIconButton
              appearance="subtle"
              spacing="compact"
              onClick={onToggleRail}
              label={railCollapsed ? t('popup.showQueueRail') : t('popup.hideQueueRail')}
              icon={
                railCollapsed ? (
                  <PanelLeftOpen
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                ) : (
                  <PanelLeftClose
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                )
              }
            />

            <span
              className="h-4 w-px shrink-0"
              style={{ backgroundColor: 'var(--ds-border)' }}
              aria-hidden="true"
            />
          </>
        )}

        {showBackButton && (
          <>
            <AdsButton
              appearance="subtle"
              spacing="compact"
              className={onToggleRail ? '' : 'gridline-subtle-lead'}
              onClick={onBack}
              aria-label={backLabel ? `Back to ${backLabel}` : 'Back to queue'}
              iconBefore={
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              }
            >
              <span className="max-w-[96px] truncate">{backLabel ? backLabel : t('common.back')}</span>
            </AdsButton>

            <span
              className="h-4 w-px shrink-0"
              style={{ backgroundColor: 'var(--ds-border)' }}
              aria-hidden="true"
            />
          </>
        )}

        <div className="flex items-center gap-1.5 min-w-0">
          {activeIssue && (
            <IssueTypeIcon
              name={activeIssue.issueType.name}
              iconUrl={activeIssue.issueType.iconUrl}
              size={16}
            />
          )}

          <span
            className="text-[12px] leading-none font-semibold tracking-tight truncate"
            style={{ color: 'var(--ds-link)' }}
          >
            {issueKey}
          </span>

          {isJsmTicket && (
            <span
              className="inline-flex items-center h-[18px] px-1.5 rounded-[4px] text-[10px] font-semibold uppercase tracking-wide shrink-0"
              style={{
                backgroundColor: 'var(--ds-background-discovery, #f3f0ff)',
                color: 'var(--ds-text-discovery, #5e4db2)',
              }}
            >
              JSM
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="ads-icon-cluster" role="group" aria-label="Ticket quick actions">
          {watchers && onToggleWatch && (
            <button
              type="button"
              onClick={onToggleWatch}
              disabled={togglingWatch}
              aria-pressed={watchers.isWatching}
              aria-label={watchers.isWatching ? t('detail.unwatch') : t('detail.watch')}
              title={watchers.isWatching ? t('detail.unwatch') : t('detail.watch')}
              className="inline-flex items-center gap-1 h-[26px] px-1.5 rounded-[4px] border-0 bg-transparent text-[11px] font-semibold tabular-nums cursor-pointer transition-colors hover:bg-[var(--ds-background-neutral-subtle-hovered)] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
              style={{
                color: watchers.isWatching
                  ? 'var(--ds-text-brand, #0c66e4)'
                  : 'var(--ds-icon-subtle)',
                backgroundColor: watchers.isWatching
                  ? 'var(--ds-background-selected, #e9f2ff)'
                  : undefined,
              }}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span>{watchers.watchCount}</span>
            </button>
          )}

          <AdsIconButton
            appearance="subtle"
            spacing="compact"
            onClick={onCopyKey}
            label={copiedAction === 'key' ? t('detail.copiedKey') : t('detail.copyKeyTitle', { key: issueKey })}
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
              onClick={onCopyLink}
              label={copiedAction === 'link' ? t('common.copiedExclaim') : t('contextMenu.copyLink')}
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

          <AdsIconButton
            appearance="subtle"
            spacing="compact"
            onClick={onRefresh}
            isDisabled={loading}
            label={loading ? 'Refreshing ticket…' : 'Refresh ticket'}
            icon={
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                strokeWidth={1.85}
                aria-hidden="true"
              />
            }
          />
        </div>

        {showOpenButton && issueUrl && (
          <AdsButton
            appearance="primary"
            spacing="compact"
            className="h-7 px-2.5"
            onClick={onOpenInJira}
            title={`Open ${issueKey} in Jira`}
            aria-label={`Open ${issueKey} in Jira`}
            iconAfter={
              <ExternalLink
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
            }
          >
            Open
          </AdsButton>
        )}
      </div>

      {/* Sticky condensed summary snapped under header once scrolled past main title */}
      {summarySticky && activeIssue && (
        <button
          type="button"
          onClick={onScrollToTop}
          title={activeIssue.summary}
          aria-label={`Scroll to top: ${activeIssue.summary}`}
          className="ads-sticky-header qbrief-sticky-bar absolute top-full left-0 right-0 px-[var(--ticket-inset)] py-1 border-b text-left text-[12px] font-medium leading-[17px] truncate border-x-0 border-t-0 cursor-pointer hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-2px]"
          style={{
            borderColor: 'var(--ds-border)',
            color: 'var(--ds-text)',
          }}
        >
          {activeIssue.summary}
        </button>
      )}
    </header>
  );
}
