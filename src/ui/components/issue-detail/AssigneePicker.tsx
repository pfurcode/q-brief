import { useEffect, useRef } from 'react';
import { useI18n } from '../../../core/i18n/index.tsx';
import type { MentionUser } from '../../../core/api/jira.ts';
import type { CurrentUser, IssueSummary } from '../../../core/storage/schema.ts';
import { AdsButton, AdsTextField } from '../ads/index.ts';
import { Avatar } from '../Avatar.tsx';

export interface AssigneePickerProps {
  canAssign: boolean;
  reassignOpen: boolean;
  setReassignOpen: (open: boolean) => void;
  reassignQuery: string;
  setReassignQuery: (query: string) => void;
  reassignLoading: boolean;
  reassignResults: readonly MentionUser[];
  assigning: boolean;
  displayedAssignee: IssueSummary['assignee'] | null;
  currentUser: CurrentUser | null;
  onAssign: (
    accountId: string | null,
    user?: { accountId: string; displayName: string; avatarUrl?: string },
  ) => void;
}

export function AssigneePicker({
  canAssign,
  reassignOpen,
  setReassignOpen,
  reassignQuery,
  setReassignQuery,
  reassignLoading,
  reassignResults,
  assigning,
  displayedAssignee,
  currentUser,
  onAssign,
}: AssigneePickerProps) {
  const { t } = useI18n();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const closeAndRestoreFocus = () => {
    setReassignOpen(false);
    setReassignQuery('');
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  useEffect(() => {
    if (!reassignOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setReassignOpen(false);
        setReassignQuery('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [reassignOpen, setReassignOpen, setReassignQuery]);

  return (
    <div className={`flex flex-col gap-0.5 min-w-0 ${reassignOpen ? 'col-span-2' : ''}`}>
      <dt
        className="text-[12px] font-medium leading-[16px]"
        style={{ color: 'var(--ds-text-subtle)' }}
      >
        {t('detail.assignee')}
      </dt>
      <dd className="flex flex-col gap-1 min-w-0 m-0 min-h-[20px]">
        {canAssign && reassignOpen ? (
          <div
            ref={popoverRef}
            className="qbrief-popover-inline w-full p-2 rounded-[4px] border flex flex-col gap-1.5"
            style={{
              backgroundColor: 'var(--ds-surface-sunken)',
              borderColor: 'var(--ds-border-focused)',
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                closeAndRestoreFocus();
              }
            }}
          >
            <AdsTextField
              isCompact
              value={reassignQuery}
              onChange={(e) => setReassignQuery(e.currentTarget.value)}
              placeholder={t('detail.searchTeammatePlaceholder')}
              aria-label={t('detail.searchTeammateAria')}
              autoFocus
            />
            {reassignLoading ? (
              <span className="text-[11px] px-1" style={{ color: 'var(--ds-text-subtlest)' }}>
                {t('common.searching')}
              </span>
            ) : reassignResults.length === 0 ? (
              <span className="text-[11px] px-1" style={{ color: 'var(--ds-text-subtlest)' }}>
                {t('detail.noAssignableUsers')}
              </span>
            ) : (
              <div className="flex flex-col max-h-[140px] overflow-y-auto">
                {reassignResults.map((user) => (
                  <button
                    key={user.accountId}
                    type="button"
                    disabled={assigning}
                    onClick={() => onAssign(user.accountId, user)}
                    className="flex items-center gap-2 px-1.5 py-1 rounded-[3px] text-left text-[12px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ds-border-focused,#388bff)]"
                    style={{ color: 'var(--ds-text)' }}
                  >
                    <Avatar
                      displayName={user.displayName}
                      avatarUrl={user.avatarUrl}
                      size="xsmall"
                    />
                    <span className="truncate">{user.displayName}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-1 pt-0.5">
              <div className="flex items-center gap-1 flex-wrap">
                {currentUser && displayedAssignee?.accountId !== currentUser.accountId && (
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    isDisabled={assigning}
                    onClick={() => onAssign(currentUser.accountId)}
                  >
                    {t('detail.assignToMe')}
                  </AdsButton>
                )}
                {displayedAssignee && (
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    isDisabled={assigning}
                    onClick={() => onAssign(null)}
                  >
                    {t('contextMenu.unassign')}
                  </AdsButton>
                )}
              </div>
              <AdsButton
                appearance="subtle"
                spacing="compact"
                isDisabled={assigning}
                onClick={closeAndRestoreFocus}
              >
                {t('common.cancel')}
              </AdsButton>
            </div>
          </div>
        ) : canAssign ? (
          <button
            ref={triggerRef}
            type="button"
            disabled={assigning}
            onClick={() => setReassignOpen(true)}
            title={t('detail.changeAssignee')}
            aria-label={t('detail.changeAssignee')}
            className="flex items-center gap-1.5 min-w-0 w-full -mx-1.5 -my-0.5 px-1.5 py-0.5 rounded-[3px] text-left border-0 bg-transparent cursor-pointer transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-1px]"
          >
            <Avatar
              displayName={displayedAssignee?.displayName ?? t('detail.unassigned')}
              avatarUrl={displayedAssignee?.avatarUrl}
              size="xsmall"
            />
            <span
              className="truncate font-medium"
              style={{
                color: displayedAssignee ? 'var(--ds-text)' : 'var(--ds-text-subtlest)',
              }}
            >
              {displayedAssignee?.displayName ?? t('detail.unassigned')}
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 min-w-0">
            <Avatar
              displayName={displayedAssignee?.displayName ?? t('detail.unassigned')}
              avatarUrl={displayedAssignee?.avatarUrl}
              size="xsmall"
            />
            <span
              className="truncate font-medium"
              style={{
                color: displayedAssignee ? 'var(--ds-text)' : 'var(--ds-text-subtlest)',
              }}
            >
              {displayedAssignee?.displayName ?? t('detail.unassigned')}
            </span>
          </div>
        )}
      </dd>
    </div>
  );
}
