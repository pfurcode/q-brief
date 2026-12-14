import { Check, ShieldCheck, X } from 'lucide-react';
import type { IssueApprovalEntry } from '../../../core/api/jsm.ts';
import { useI18n } from '../../../core/i18n/index.tsx';
import { Avatar } from '../Avatar.tsx';
import { AdsButton, AdsLozenge } from '../ads/index.ts';

export interface AnsweringApprovalState {
  id: string;
  decision: 'approve' | 'decline';
}

export interface ApprovalBannerProps {
  approvals: readonly IssueApprovalEntry[];
  answeringApproval: AnsweringApprovalState | null;
  onAnswerApproval: (approvalId: string, decision: 'approve' | 'decline') => void;
}

export function ApprovalBanner({
  approvals,
  answeringApproval,
  onAnswerApproval,
}: ApprovalBannerProps) {
  const { t } = useI18n();

  const pendingApprovals = approvals.filter((ap) => ap.finalDecision === 'pending');
  if (pendingApprovals.length === 0) {
    return null;
  }

  // Sort actionable approvals (where current user can answer) first.
  const ordered = [...pendingApprovals].sort(
    (a, b) => Number(b.canAnswerApproval) - Number(a.canAnswerApproval),
  );

  return (
    <section
      aria-label={t('approvals.pendingRegion')}
      className="flex flex-col gap-2"
    >
      {ordered.map((ap) => {
        const isActionable = ap.canAnswerApproval;
        const isSubmitting = answeringApproval?.id === ap.id;
        const isApproving = isSubmitting && answeringApproval?.decision === 'approve';
        const isDeclining = isSubmitting && answeringApproval?.decision === 'decline';
        const isBusy = answeringApproval !== null;

        return (
          <div
            key={ap.id}
            className="rounded-[3px] px-3 py-2.5 border flex flex-col gap-2"
            style={{
              backgroundColor: isActionable
                ? 'var(--ds-background-information, #e9f2ff)'
                : 'var(--ds-background-warning, #fff7d6)',
              borderColor: isActionable
                ? 'color-mix(in srgb, var(--ds-border-information, #1d7afc) 35%, transparent)'
                : 'color-mix(in srgb, var(--ds-border-warning, #cf9f02) 35%, transparent)',
              color: 'var(--ds-text)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <ShieldCheck
                  className="w-4 h-4 shrink-0 mt-[1px]"
                  style={{
                    color: isActionable
                      ? 'var(--ds-icon-information, #0c66e4)'
                      : 'var(--ds-icon-warning, #cf9f02)',
                  }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span
                    className="text-[12.5px] font-semibold leading-[17px]"
                    style={{ color: 'var(--ds-text)' }}
                  >
                    {isActionable
                      ? t('approvals.yourApprovalRequired')
                      : t('approvals.waitingForApproval')}
                  </span>
                  <span
                    className="text-[12px] leading-[16px] truncate"
                    style={{ color: 'var(--ds-text-subtle)' }}
                    title={ap.name}
                  >
                    {ap.name}
                  </span>
                </div>
              </div>
              <AdsLozenge appearance="moved" isBold={false}>
                {t('approvals.decision.pending')}
              </AdsLozenge>
            </div>

            {ap.approvers.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap pl-6">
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
                        className="font-medium"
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

            {isActionable && (
              <div className="flex items-center gap-1.5 pl-6 pt-0.5">
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  isDisabled={isBusy}
                  isLoading={isApproving}
                  iconBefore={<Check className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />}
                  onClick={() => onAnswerApproval(ap.id, 'approve')}
                >
                  {t('common.approve')}
                </AdsButton>
                <AdsButton
                  appearance="danger"
                  spacing="compact"
                  isDisabled={isBusy}
                  isLoading={isDeclining}
                  iconBefore={<X className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />}
                  onClick={() => onAnswerApproval(ap.id, 'decline')}
                >
                  {t('common.decline')}
                </AdsButton>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
