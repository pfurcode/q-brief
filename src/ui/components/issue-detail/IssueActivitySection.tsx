import type { RefObject } from 'react';
import {
  ArrowUpDown,
  Check,
  Clock,
  History,
  Link2,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { adfToEditableText } from '../../../core/adf/builder.ts';
import { useI18n } from '../../../core/i18n/index.tsx';
import type {
  IssueComment,
  IssueDetail as IssueDetailData,
  IssueHistoryEntry,
  IssueWorklogEntry,
} from '../../../core/api/jira.ts';
import type { AnsweringApprovalState } from './ApprovalBanner.tsx';
import type { IssueApprovalEntry } from '../../../core/api/jsm.ts';
import type { CurrentUser } from '../../../core/storage/schema.ts';
import { useSlidingPill } from '../../hooks/useSlidingPill.ts';
import { AdfRenderer } from '../AdfRenderer.tsx';
import { AdsButton, AdsLozenge, type AdsLozengeAppearance } from '../ads/index.ts';
import { Avatar } from '../Avatar.tsx';
import { CommentComposer } from '../CommentComposer.tsx';
import { CommentEditor } from '../CommentEditor.tsx';
import { Timestamp } from '../Timestamp.tsx';
import { WorklogForm } from '../WorklogForm.tsx';

export type ActivityTabId = 'all' | 'comments' | 'history' | 'worklog' | 'approvals';

export type UnifiedActivityItem =
  | { kind: 'comment'; sortMs: number; key: string; comment: IssueComment }
  | { kind: 'history'; sortMs: number; key: string; entry: IssueHistoryEntry }
  | { kind: 'worklog'; sortMs: number; key: string; entry: IssueWorklogEntry }
  | { kind: 'approval'; sortMs: number; key: string; entry: IssueApprovalEntry };

export interface IssueActivitySectionProps {
  sectionRef: RefObject<HTMLElement>;
  issueKey: string;
  issueUrl: string | null;
  detail: IssueDetailData | null;
  loading: boolean;
  isJsmTicket: boolean;
  canComment: boolean;
  canLogWork: boolean;
  commentContextLoading: boolean;
  initialDraft: string;
  currentUser: CurrentUser | null;
  commentCount: number | null;
  commentFilter: 'all' | 'internal' | 'public';
  setCommentFilter: (mode: 'all' | 'internal' | 'public') => void;
  commentOrder: 'oldest' | 'newest';
  onToggleOrder: () => void;
  activityTab: ActivityTabId;
  onSelectActivityTab: (tab: ActivityTabId) => void;
  activityLoading: boolean;
  activityError: string | null;
  onRetryActivity?: () => void;
  displayedComments: readonly IssueComment[];
  sortedHistory: readonly IssueHistoryEntry[];
  sortedWorklogs: readonly IssueWorklogEntry[];
  sortedApprovals: readonly IssueApprovalEntry[];
  unifiedActivity: readonly UnifiedActivityItem[];
  answeringApproval: AnsweringApprovalState | null;
  copiedCommentId: string | null;
  editingCommentId: string | null;
  setEditingCommentId: (id: string | null) => void;
  confirmDeleteCommentId: string | null;
  setConfirmDeleteCommentId: (id: string | null | ((cur: string | null) => string | null)) => void;
  deletingCommentId: string | null;
  onCommentAdded: (comment: IssueComment) => void;
  onCommentUpdated: (comment: IssueComment) => void;
  onDeleteComment: (commentId: string) => void;
  onCopyCommentLink: (commentId: string, commentUrl: string) => void;
  onAnswerApproval: (approvalId: string, decision: 'approve' | 'decline') => void;
  logWorkOpen: boolean;
  setLogWorkOpen: (open: boolean) => void;
  editingWorklogId: string | null;
  setEditingWorklogId: (id: string | null) => void;
  confirmDeleteWorklogId: string | null;
  setConfirmDeleteWorklogId: (id: string | null | ((cur: string | null) => string | null)) => void;
  deletingWorklogId: string | null;
  onWorklogAdded: (entry: IssueWorklogEntry) => void;
  onWorklogUpdated: (entry: IssueWorklogEntry) => void;
  onDeleteWorklog: (worklogId: string) => void;
}

export function IssueActivitySection({
  sectionRef,
  issueKey,
  issueUrl,
  detail,
  loading,
  isJsmTicket,
  canComment,
  canLogWork,
  commentContextLoading,
  initialDraft,
  currentUser,
  commentCount,
  commentFilter,
  setCommentFilter,
  commentOrder,
  onToggleOrder,
  activityTab,
  onSelectActivityTab,
  activityLoading,
  activityError,
  onRetryActivity,
  displayedComments,
  sortedHistory,
  sortedWorklogs,
  sortedApprovals,
  unifiedActivity,
  answeringApproval,
  copiedCommentId,
  editingCommentId,
  setEditingCommentId,
  confirmDeleteCommentId,
  setConfirmDeleteCommentId,
  deletingCommentId,
  onCommentAdded,
  onCommentUpdated,
  onDeleteComment,
  onCopyCommentLink,
  onAnswerApproval,
  logWorkOpen,
  setLogWorkOpen,
  editingWorklogId,
  setEditingWorklogId,
  confirmDeleteWorklogId,
  setConfirmDeleteWorklogId,
  deletingWorklogId,
  onWorklogAdded,
  onWorklogUpdated,
  onDeleteWorklog,
}: IssueActivitySectionProps) {
  const { t } = useI18n();
  const {
    containerRef: activityTabsRef,
    registerItem: registerActivityTab,
    metrics: activityPill,
  } = useSlidingPill(activityTab, `${issueKey}-${commentCount ?? ''}-${isJsmTicket}`);

  return (
    <section ref={sectionRef} className="scroll-mt-[36px] flex flex-col gap-2.5 pb-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <h2
            className="text-[14px] font-semibold leading-[20px] m-0"
            style={{ color: 'var(--ds-text)' }}
          >
            Activity
          </h2>
          {detail?.commentTotal && detail.commentTotal > detail.comments.length && (
            <span className="text-[11px]" style={{ color: 'var(--ds-text-subtlest)' }}>
              Showing {detail.comments.length} of {detail.commentTotal} comments
            </span>
          )}
        </div>

        {isJsmTicket &&
          (activityTab === 'comments' || activityTab === 'all') &&
          detail &&
          detail.comments.length > 0 && (
            <div
              role="group"
              aria-label="Filter comments"
              className="inline-flex items-center h-6 box-border rounded-[3px] p-0.5 border"
              style={{
                backgroundColor: 'var(--ds-surface)',
                borderColor: 'var(--ds-border)',
              }}
            >
              {(['all', 'internal', 'public'] as const).map((mode) => {
                const active = commentFilter === mode;
                const label =
                  mode === 'all'
                    ? t('comments.filterAll')
                    : mode === 'internal'
                      ? t('comments.filterInternal')
                      : t('comments.filterCustomer');
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCommentFilter(mode)}
                    className="inline-flex items-center h-full px-1.5 rounded-[2px] text-[10px] font-medium leading-none border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-1px]"
                    style={{
                      backgroundColor: active
                        ? 'var(--ds-background-selected)'
                        : 'transparent',
                      color: active ? 'var(--ds-text-selected)' : 'var(--ds-text-subtle)',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
      </div>

      {canComment && (
        <CommentComposer
          key={issueKey}
          issueKey={issueKey}
          isJsm={isJsmTicket}
          disabled={commentContextLoading}
          initialDraft={initialDraft}
          onCommentAdded={onCommentAdded}
        />
      )}

      {/* Compact Activity Bar between composer and feed */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {(() => {
          const tabs = [
            { id: 'all' as const, label: 'All' },
            {
              id: 'comments' as const,
              label:
                commentCount !== null && commentCount > 0
                  ? `Comments (${commentCount})`
                  : 'Comments',
            },
            { id: 'history' as const, label: 'History' },
            { id: 'worklog' as const, label: t('worklog.title') },
            ...(isJsmTicket ? [{ id: 'approvals' as const, label: t('approvals.tab') }] : []),
          ];
          return (
            <div
              ref={activityTabsRef}
              role="tablist"
              aria-label="Activity view"
              onKeyDown={(e) => {
                const idx = tabs.findIndex((item) => item.id === activityTab);
                if (idx === -1) return;
                let nextIdx = -1;
                if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
                else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
                else if (e.key === 'Home') nextIdx = 0;
                else if (e.key === 'End') nextIdx = tabs.length - 1;
                if (nextIdx !== -1) {
                  e.preventDefault();
                  const nextId = tabs[nextIdx].id;
                  onSelectActivityTab(nextId);
                  document.getElementById(`activity-tab-${nextId}`)?.focus();
                }
              }}
              className="relative inline-flex items-center h-6 box-border rounded-[4px] p-0.5 border gap-0.5"
              style={{
                backgroundColor: 'var(--ds-surface-sunken)',
                borderColor: 'var(--ds-border)',
              }}
            >
              {activityPill.ready && (
                <span
                  aria-hidden="true"
                  className="qbrief-segmented-pill"
                  style={{
                    width: activityPill.width,
                    transform: `translateX(${activityPill.left}px)`,
                    backgroundColor: 'var(--ds-background-selected)',
                    boxShadow:
                      'inset 0 0 0 1px color-mix(in srgb, var(--ds-border-selected, #0c66e4) 24%, transparent)',
                  }}
                />
              )}
              {tabs.map((tab) => {
                const active = activityTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    id={`activity-tab-${tab.id}`}
                    ref={registerActivityTab(tab.id)}
                    type="button"
                    role="tab"
                    tabIndex={active ? 0 : -1}
                    aria-selected={active}
                    aria-controls={`activity-panel-${tab.id}`}
                    onClick={() => onSelectActivityTab(tab.id)}
                    className="relative z-[1] inline-flex items-center h-full px-2 rounded-[3px] text-[11px] font-medium leading-none border-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-1px]"
                    style={{
                      backgroundColor:
                        active && !activityPill.ready
                          ? 'var(--ds-background-selected)'
                          : 'transparent',
                      color: active ? 'var(--ds-text-selected)' : 'var(--ds-text-subtle)',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          );
        })()}

        <button
          type="button"
          onClick={onToggleOrder}
          title={commentOrder === 'oldest' ? t('comments.oldestFirst') : t('comments.newestFirst')}
          className="inline-flex items-center gap-1 h-6 box-border px-2 rounded-[4px] text-[11px] font-medium leading-none border border-[var(--ds-border)] bg-[var(--ds-surface)] cursor-pointer transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
          style={{
            color: 'var(--ds-text-subtle)',
          }}
        >
          <ArrowUpDown className="w-3 h-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          <span>{commentOrder === 'oldest' ? 'Oldest' : 'Newest'}</span>
        </button>
      </div>

      {activityError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] border text-[11px]"
          style={{
            backgroundColor: 'var(--ds-background-danger)',
            borderColor: 'var(--ds-border-danger)',
            color: 'var(--ds-text-danger)',
          }}
        >
          <span className="min-w-0">{activityError}</span>
          {onRetryActivity && (
            <AdsButton appearance="subtle" spacing="compact" onClick={onRetryActivity}>
              {t('common.retry')}
            </AdsButton>
          )}
        </div>
      )}

      <div
        key={activityTab}
        id={`activity-panel-${activityTab}`}
        role="tabpanel"
        aria-labelledby={`activity-tab-${activityTab}`}
        className="qbrief-tab-enter"
      >
        {(loading && !detail) || activityLoading ? (
          <div className="flex flex-col gap-2">
            {[0, 1].map((idx) => (
              <div key={idx} className="qbrief-shimmer h-14 rounded-[4px]" />
            ))}
          </div>
        ) : activityTab === 'history' ? (
          sortedHistory.length === 0 ? (
            <p className="text-[12px] italic m-0" style={{ color: 'var(--ds-text-subtlest)' }}>
              No history recorded yet.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {sortedHistory.map((entry) => (
                <article
                  key={entry.id}
                  className="px-3 py-2 rounded-[3px] border flex flex-col gap-1.5"
                  style={{
                    backgroundColor: 'var(--ds-surface)',
                    borderColor: 'var(--ds-border)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Avatar
                        displayName={entry.author.displayName}
                        avatarUrl={entry.author.avatarUrl}
                        size="xsmall"
                      />
                      <span
                        className="text-[12px] font-semibold truncate"
                        style={{ color: 'var(--ds-text)' }}
                      >
                        {entry.author.displayName}
                      </span>
                    </div>
                    <Timestamp
                      value={entry.created}
                      className="text-[11px] shrink-0"
                      style={{ color: 'var(--ds-text-subtlest)' }}
                    />
                  </div>
                  <div className="flex flex-col gap-1 pl-6">
                    {entry.items.map((item, idx) => (
                      <div
                        key={`${entry.id}-${idx}`}
                        className="text-[11.5px] leading-[16px] flex items-center gap-1.5 flex-wrap"
                        style={{ color: 'var(--ds-text-subtle)' }}
                      >
                        <History className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="font-medium capitalize" style={{ color: 'var(--ds-text)' }}>
                          {item.field}
                        </span>
                        {item.fromString && (
                          <span
                            className="line-through truncate max-w-[140px]"
                            title={item.fromString}
                          >
                            {item.fromString}
                          </span>
                        )}
                        <span aria-hidden="true">→</span>
                        <span
                          className="font-medium truncate max-w-[180px]"
                          style={{ color: 'var(--ds-text)' }}
                          title={item.toString || 'None'}
                        >
                          {item.toString || 'None'}
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )
        ) : activityTab === 'worklog' ? (
          <div className="flex flex-col gap-2.5">
            {canLogWork && !logWorkOpen && (
              <div className="flex items-center justify-between gap-2">
                <div
                  className="text-[11.5px] tabular-nums"
                  style={{ color: 'var(--ds-text-subtle)' }}
                >
                  {detail?.timeTracking?.timeSpent
                    ? t('worklog.logged', { time: detail.timeTracking.timeSpent })
                    : null}
                  {detail?.timeTracking?.timeSpent && detail?.timeTracking?.remainingEstimate
                    ? ' · '
                    : null}
                  {detail?.timeTracking?.remainingEstimate
                    ? t('worklog.remaining', { time: detail.timeTracking.remainingEstimate })
                    : null}
                </div>
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  onClick={() => {
                    setLogWorkOpen(true);
                    setEditingWorklogId(null);
                    setConfirmDeleteWorklogId(null);
                  }}
                  iconBefore={<Clock className="w-3.5 h-3.5" aria-hidden="true" />}
                >
                  {t('worklog.logWork')}
                </AdsButton>
              </div>
            )}

            {canLogWork && logWorkOpen && (
              <WorklogForm
                issueKey={issueKey}
                mode="add"
                onSaved={onWorklogAdded}
                onCancel={() => setLogWorkOpen(false)}
              />
            )}

            {sortedWorklogs.length === 0 ? (
              <p className="text-[12px] italic m-0" style={{ color: 'var(--ds-text-subtlest)' }}>
                {t('worklog.empty')}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {sortedWorklogs.map((entry) => {
                  const isOwnWorklog = Boolean(
                    currentUser?.accountId &&
                      entry.author.accountId &&
                      entry.author.accountId === currentUser.accountId,
                  );
                  const canEditWl = Boolean(
                    detail?.permissions?.canEditAllWorklogs ||
                      (isOwnWorklog && (detail?.permissions?.canEditOwnWorklogs ?? true)),
                  );
                  const canDeleteWl = Boolean(
                    detail?.permissions?.canDeleteAllWorklogs ||
                      (isOwnWorklog && (detail?.permissions?.canDeleteOwnWorklogs ?? true)),
                  );
                  const isEditingThis = editingWorklogId === entry.id;
                  const isConfirmingDelete = confirmDeleteWorklogId === entry.id;
                  const isDeletingThis = deletingWorklogId === entry.id;

                  return (
                    <article
                      key={entry.id}
                      className="group/wl px-3 py-2 rounded-[3px] border flex flex-col gap-1.5"
                      style={{
                        backgroundColor: 'var(--ds-surface)',
                        borderColor: 'var(--ds-border)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Avatar
                            displayName={entry.author.displayName}
                            avatarUrl={entry.author.avatarUrl}
                            size="xsmall"
                          />
                          <span
                            className="text-[12px] font-semibold truncate"
                            style={{ color: 'var(--ds-text)' }}
                          >
                            {entry.author.displayName}
                          </span>
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[11px] font-semibold tabular-nums"
                            style={{
                              backgroundColor: 'var(--ds-background-information)',
                              color: 'var(--ds-text-information)',
                            }}
                          >
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            {entry.timeSpent}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {!isEditingThis && canEditWl && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingWorklogId(entry.id);
                                setConfirmDeleteWorklogId(null);
                                setLogWorkOpen(false);
                              }}
                              title={t('worklog.edit')}
                              aria-label={t('worklog.edit')}
                              className="inline-flex items-center justify-center w-5 h-5 rounded-[3px] border-0 bg-transparent cursor-pointer opacity-45 group-hover/wl:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)]"
                              style={{ color: 'var(--ds-icon-subtle)' }}
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                          {!isEditingThis && canDeleteWl && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteWorklogId((cur) =>
                                  cur === entry.id ? null : entry.id,
                                )
                              }
                              title={t('worklog.delete')}
                              aria-label={t('worklog.delete')}
                              className={`inline-flex items-center justify-center w-5 h-5 rounded-[3px] border-0 bg-transparent cursor-pointer ${isConfirmingDelete ? 'opacity-100' : 'opacity-45'} group-hover/wl:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)]`}
                              style={{ color: 'var(--ds-icon-subtle)' }}
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                          <Timestamp
                            value={entry.started || entry.created}
                            className="text-[11px] shrink-0"
                            style={{ color: 'var(--ds-text-subtlest)' }}
                          />
                        </div>
                      </div>

                      {isConfirmingDelete && (
                        <div
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[3px] border text-[11px]"
                          style={{
                            backgroundColor: 'var(--ds-background-danger)',
                            borderColor: 'var(--ds-border-danger)',
                            color: 'var(--ds-text-danger)',
                          }}
                        >
                          <span className="font-medium">{t('worklog.deleteConfirm')}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <AdsButton
                              appearance="subtle"
                              spacing="compact"
                              isDisabled={isDeletingThis}
                              onClick={() => setConfirmDeleteWorklogId(null)}
                            >
                              {t('common.cancel')}
                            </AdsButton>
                            <AdsButton
                              appearance="danger"
                              spacing="compact"
                              isLoading={isDeletingThis}
                              isDisabled={isDeletingThis}
                              onClick={() => onDeleteWorklog(entry.id)}
                            >
                              {t('common.delete')}
                            </AdsButton>
                          </div>
                        </div>
                      )}

                      {isEditingThis ? (
                        <WorklogForm
                          issueKey={issueKey}
                          mode="edit"
                          worklogId={entry.id}
                          initialTimeSpent={
                            entry.timeSpent === '-' || entry.timeSpent === '—' ? '' : entry.timeSpent
                          }
                          initialStarted={entry.started || entry.created}
                          initialComment={
                            entry.comment ? adfToEditableText(entry.comment).text : ''
                          }
                          onSaved={onWorklogUpdated}
                          onCancel={() => setEditingWorklogId(null)}
                        />
                      ) : (
                        entry.comment && (
                          <div className="pl-6">
                            <AdfRenderer value={entry.comment} emptyText="" />
                          </div>
                        )
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : activityTab === 'approvals' ? (
          sortedApprovals.length === 0 ? (
            <p className="text-[12px] italic m-0" style={{ color: 'var(--ds-text-subtlest)' }}>
              {t('approvals.empty')}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {sortedApprovals.map((ap) => {
                const lozengeAppearance: AdsLozengeAppearance =
                  ap.finalDecision === 'approved'
                    ? 'success'
                    : ap.finalDecision === 'declined'
                      ? 'removed'
                      : 'moved';
                const isSubmitting = answeringApproval?.id === ap.id;
                const isBusy = answeringApproval !== null;
                return (
                  <article
                    key={ap.id}
                    className="px-3 py-2 rounded-[3px] border flex flex-col gap-1.5"
                    style={{
                      backgroundColor: 'var(--ds-surface)',
                      borderColor: 'var(--ds-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ShieldCheck
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--ds-icon-subtle)' }}
                          aria-hidden="true"
                        />
                        <span
                          className="text-[12px] font-semibold truncate"
                          style={{ color: 'var(--ds-text)' }}
                        >
                          {ap.name}
                        </span>
                      </div>
                      <AdsLozenge appearance={lozengeAppearance} isBold={false}>
                        {t(`approvals.decision.${ap.finalDecision}`)}
                      </AdsLozenge>
                    </div>

                    {ap.approvers.length > 0 && (
                      <div className="flex items-center gap-2 flex-wrap pl-5">
                        {ap.approvers.map((approver, idx) => (
                          <span
                            key={approver.accountId ?? `${ap.id}-ap-${idx}`}
                            className="inline-flex items-center gap-1 text-[11px]"
                            style={{ color: 'var(--ds-text-subtle)' }}
                          >
                            <Avatar
                              displayName={approver.displayName}
                              avatarUrl={approver.avatarUrl}
                              size="xsmall"
                            />
                            <span>{approver.displayName}</span>
                            {approver.decision !== 'pending' && (
                              <span
                                style={{
                                  color:
                                    approver.decision === 'approved'
                                      ? 'var(--ds-text-success)'
                                      : 'var(--ds-text-danger)',
                                }}
                              >
                                ({t(`approvals.decision.${approver.decision}`)})
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}

                    {ap.canAnswerApproval && ap.finalDecision === 'pending' && (
                      <div className="flex items-center gap-1.5 pl-5 pt-0.5">
                        <AdsButton
                          appearance="primary"
                          spacing="compact"
                          isDisabled={isBusy}
                          isLoading={isSubmitting && answeringApproval?.decision === 'approve'}
                          onClick={() => onAnswerApproval(ap.id, 'approve')}
                        >
                          {t('common.approve')}
                        </AdsButton>
                        <AdsButton
                          appearance="danger"
                          spacing="compact"
                          isDisabled={isBusy}
                          isLoading={isSubmitting && answeringApproval?.decision === 'decline'}
                          onClick={() => onAnswerApproval(ap.id, 'decline')}
                        >
                          {t('common.decline')}
                        </AdsButton>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )
        ) : activityTab === 'all' ? (
          unifiedActivity.length === 0 ? (
            <p className="text-[12px] italic m-0" style={{ color: 'var(--ds-text-subtlest)' }}>
              No activity yet.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {unifiedActivity.map((item) => {
                if (item.kind === 'history') {
                  const entry = item.entry;
                  return (
                    <article
                      key={item.key}
                      className="px-3 py-2 rounded-[3px] border flex flex-col gap-1"
                      style={{
                        backgroundColor: 'var(--ds-surface-sunken)',
                        borderColor: 'var(--ds-border)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Avatar
                            displayName={entry.author.displayName}
                            avatarUrl={entry.author.avatarUrl}
                            size="xsmall"
                          />
                          <span className="text-[11.5px] font-semibold truncate">
                            {entry.author.displayName}
                          </span>
                          <span
                            className="text-[11px]"
                            style={{ color: 'var(--ds-text-subtlest)' }}
                          >
                            updated
                          </span>
                        </div>
                        <Timestamp
                          value={entry.created}
                          className="text-[11px] shrink-0"
                          style={{ color: 'var(--ds-text-subtlest)' }}
                        />
                      </div>
                      <div className="flex flex-col gap-0.5 pl-6">
                        {entry.items.map((diff, idx) => (
                          <div
                            key={`${entry.id}-${idx}`}
                            className="text-[11px] leading-[15px] flex items-center gap-1 flex-wrap"
                            style={{ color: 'var(--ds-text-subtle)' }}
                          >
                            <span
                              className="font-medium capitalize"
                              style={{ color: 'var(--ds-text)' }}
                            >
                              {diff.field}:
                            </span>
                            {diff.fromString && (
                              <span className="line-through truncate max-w-[130px]">
                                {diff.fromString}
                              </span>
                            )}
                            <span>→</span>
                            <span
                              className="font-medium truncate max-w-[170px]"
                              style={{ color: 'var(--ds-text)' }}
                            >
                              {diff.toString || 'None'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </article>
                  );
                }
                if (item.kind === 'worklog') {
                  const entry = item.entry;
                  return (
                    <article
                      key={item.key}
                      className="px-3 py-2 rounded-[3px] border flex flex-col gap-1"
                      style={{
                        backgroundColor: 'var(--ds-surface)',
                        borderColor: 'var(--ds-border)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Avatar
                            displayName={entry.author.displayName}
                            avatarUrl={entry.author.avatarUrl}
                            size="xsmall"
                          />
                          <span className="text-[11.5px] font-semibold truncate">
                            {entry.author.displayName}
                          </span>
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[10.5px] font-semibold tabular-nums"
                            style={{
                              backgroundColor: 'var(--ds-background-information)',
                              color: 'var(--ds-text-information)',
                            }}
                          >
                            <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                            {entry.timeSpent}
                          </span>
                        </div>
                        <Timestamp
                          value={entry.started || entry.created}
                          className="text-[11px] shrink-0"
                          style={{ color: 'var(--ds-text-subtlest)' }}
                        />
                      </div>
                      {entry.comment && (
                        <div className="pl-6">
                          <AdfRenderer value={entry.comment} emptyText="" />
                        </div>
                      )}
                    </article>
                  );
                }
                if (item.kind === 'approval') {
                  const ap = item.entry;
                  const lozengeAppearance: AdsLozengeAppearance =
                    ap.finalDecision === 'approved'
                      ? 'success'
                      : ap.finalDecision === 'declined'
                        ? 'removed'
                        : 'moved';
                  return (
                    <article
                      key={item.key}
                      className="px-3 py-2 rounded-[3px] border flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--ds-surface)',
                        borderColor: 'var(--ds-border)',
                      }}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ShieldCheck
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--ds-icon-subtle)' }}
                          aria-hidden="true"
                        />
                        <span className="text-[12px] font-semibold truncate">{ap.name}</span>
                      </div>
                      <AdsLozenge appearance={lozengeAppearance} isBold={false}>
                        {t(`approvals.decision.${ap.finalDecision}`)}
                      </AdsLozenge>
                    </article>
                  );
                }
                const comment = item.comment;
                return (
                  <article
                    key={item.key}
                    className="p-3 rounded-[3px] border flex flex-col gap-1.5"
                    style={
                      comment.isInternal
                        ? {
                            backgroundColor: 'var(--ds-background-warning)',
                            borderColor: 'var(--ds-border-warning)',
                          }
                        : {
                            backgroundColor: 'var(--ds-surface)',
                            borderColor: 'var(--ds-border)',
                          }
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Avatar
                          displayName={comment.author.displayName}
                          avatarUrl={comment.author.avatarUrl}
                          size="xsmall"
                        />
                        <span className="text-[12px] font-semibold truncate">
                          {comment.author.displayName}
                        </span>
                        <Timestamp
                          value={comment.created}
                          className="text-[11px] shrink-0"
                          style={{ color: 'var(--ds-text-subtlest)' }}
                        />
                      </div>
                      {comment.isInternal ? (
                        <AdsLozenge appearance="moved" isBold={false}>
                          {t('comments.internalNote')}
                        </AdsLozenge>
                      ) : isJsmTicket ? (
                        <AdsLozenge appearance="inprogress" isBold={false}>
                          {t('comments.customerReply')}
                        </AdsLozenge>
                      ) : null}
                    </div>
                    <AdfRenderer
                      value={comment.body}
                      emptyText=""
                      attachments={detail?.attachments}
                      contextCreated={comment.created}
                    />
                  </article>
                );
              })}
            </div>
          )
        ) : !detail || displayedComments.length === 0 ? (
          <p className="text-[12px] italic m-0" style={{ color: 'var(--ds-text-subtlest)' }}>
            {detail && detail.comments.length > 0 ? t('comments.emptyFilter') : t('comments.empty')}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {displayedComments.map((comment) => {
              const isInternal = comment.isInternal;
              const isEdited = Boolean(
                comment.updated && comment.created && comment.updated !== comment.created,
              );
              const isOwnComment = Boolean(
                currentUser?.accountId && comment.author.accountId === currentUser.accountId,
              );
              const canEditThisComment = Boolean(
                detail?.permissions?.canEditAllComments ||
                  (isOwnComment && (detail?.permissions?.canEditOwnComments ?? true)),
              );
              const canDeleteThisComment = Boolean(
                detail?.permissions?.canDeleteAllComments ||
                  (isOwnComment && (detail?.permissions?.canDeleteOwnComments ?? true)),
              );
              const isEditingThis = editingCommentId === comment.id;
              const isConfirmingDelete = confirmDeleteCommentId === comment.id;
              const isDeletingThis = deletingCommentId === comment.id;
              const commentUrl =
                issueUrl && comment.id
                  ? `${issueUrl}?focusedCommentId=${encodeURIComponent(comment.id)}`
                  : null;

              return (
                <article
                  key={comment.id}
                  className="group p-3 rounded-[3px] border flex flex-col gap-2"
                  style={
                    isInternal
                      ? {
                          backgroundColor: 'var(--ds-background-warning)',
                          borderColor: 'var(--ds-border-warning)',
                        }
                      : {
                          backgroundColor: 'var(--ds-surface)',
                          borderColor: 'var(--ds-border)',
                        }
                  }
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar
                        displayName={comment.author.displayName}
                        avatarUrl={comment.author.avatarUrl}
                        size="xsmall"
                      />
                      <span
                        className="text-[12px] font-semibold truncate"
                        style={{ color: 'var(--ds-text)' }}
                      >
                        {comment.author.displayName}
                      </span>
                      <Timestamp
                        value={comment.created}
                        suffix={isEdited ? ` ${t('comments.edited')}` : undefined}
                        className="text-[11px] shrink-0"
                        style={{ color: 'var(--ds-text-subtlest)' }}
                      />
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {canEditThisComment && !isEditingThis && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteCommentId(null);
                            setEditingCommentId(comment.id);
                          }}
                          aria-label={t('comments.edit')}
                          title={t('comments.edit')}
                          className="opacity-45 group-hover:opacity-100 focus-visible:opacity-100 inline-flex items-center justify-center w-5 h-5 rounded-[2px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] transition-opacity focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                          style={{ color: 'var(--ds-icon-subtle)' }}
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                      {canDeleteThisComment && !isEditingThis && (
                        <button
                          type="button"
                          disabled={isDeletingThis}
                          onClick={() => {
                            setEditingCommentId(null);
                            setConfirmDeleteCommentId((cur) =>
                              cur === comment.id ? null : comment.id,
                            );
                          }}
                          aria-label={t('comments.delete')}
                          title={t('comments.delete')}
                          className={`${isConfirmingDelete ? 'opacity-100' : 'opacity-45'} group-hover:opacity-100 focus-visible:opacity-100 inline-flex items-center justify-center w-5 h-5 rounded-[2px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-danger-hovered,rgba(201,55,44,0.12))] transition-opacity focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1`}
                          style={{ color: 'var(--ds-icon-subtle)' }}
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                      {commentUrl && (
                        <button
                          type="button"
                          onClick={() => onCopyCommentLink(comment.id, commentUrl)}
                          aria-label="Copy comment link"
                          title={
                            copiedCommentId === comment.id
                              ? 'Copied comment link!'
                              : 'Copy comment link'
                          }
                          className="opacity-45 group-hover:opacity-100 focus-visible:opacity-100 inline-flex items-center justify-center w-5 h-5 rounded-[2px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] transition-opacity focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                          style={{
                            color:
                              copiedCommentId === comment.id
                                ? 'var(--ds-icon-success)'
                                : 'var(--ds-icon-subtle)',
                          }}
                        >
                          {copiedCommentId === comment.id ? (
                            <Check className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Link2 className="w-3 h-3" aria-hidden="true" />
                          )}
                        </button>
                      )}
                      {isInternal ? (
                        <AdsLozenge appearance="moved" isBold={false}>
                          {t('comments.internalNote')}
                        </AdsLozenge>
                      ) : isJsmTicket ? (
                        <AdsLozenge appearance="inprogress" isBold={false}>
                          {t('comments.customerReply')}
                        </AdsLozenge>
                      ) : null}
                    </div>
                  </div>

                  {isConfirmingDelete && (
                    <div
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[3px] border text-[11px]"
                      style={{
                        backgroundColor: 'var(--ds-background-danger)',
                        borderColor: 'var(--ds-border-danger)',
                        color: 'var(--ds-text-danger)',
                      }}
                    >
                      <span className="font-medium">{t('comments.deleteConfirm')}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <AdsButton
                          appearance="subtle"
                          spacing="compact"
                          isDisabled={isDeletingThis}
                          onClick={() => setConfirmDeleteCommentId(null)}
                        >
                          {t('common.cancel')}
                        </AdsButton>
                        <AdsButton
                          appearance="danger"
                          spacing="compact"
                          isLoading={isDeletingThis}
                          isDisabled={isDeletingThis}
                          onClick={() => onDeleteComment(comment.id)}
                        >
                          {t('common.delete')}
                        </AdsButton>
                      </div>
                    </div>
                  )}

                  {isEditingThis ? (
                    (() => {
                      const editable = adfToEditableText(comment.body);
                      return (
                        <CommentEditor
                          issueKey={issueKey}
                          commentId={comment.id}
                          initialText={editable.text}
                          initialMentions={editable.mentions}
                          onSaved={onCommentUpdated}
                          onCancel={() => setEditingCommentId(null)}
                          labels={{
                            save: t('common.save'),
                            saving: t('common.saving'),
                            cancel: t('common.cancel'),
                            placeholder: t('comments.editPlaceholder'),
                          }}
                        />
                      );
                    })()
                  ) : (
                    <AdfRenderer
                      value={comment.body}
                      emptyText=""
                      attachments={detail?.attachments}
                      contextCreated={comment.created}
                    />
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
