import { ExternalLink, Inbox, PanelLeftOpen } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import { AdsButton, AdsIconButton } from '../../ui/components/ads/index.ts';

export interface EmptyTicketPaneProps {
  railCollapsed: boolean;
  onExpandRail: () => void;
  openQueueInJiraUrl: string | null;
  hasQueueJql: boolean;
  onOpenQueueInJira: () => void;
}

export function EmptyTicketPane({
  railCollapsed,
  onExpandRail,
  openQueueInJiraUrl,
  hasQueueJql,
  onOpenQueueInJira,
}: EmptyTicketPaneProps) {
  const { t } = useI18n();

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div
        className="h-[46px] flex items-center justify-between gap-2 px-[var(--ticket-inset)] border-b shrink-0"
        style={{
          backgroundColor: 'var(--ds-surface)',
          borderColor: 'var(--ds-border)',
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {railCollapsed && (
            <AdsIconButton
              appearance="subtle"
              spacing="compact"
              onClick={onExpandRail}
              label={t('popup.showQueueRail')}
              icon={
                <PanelLeftOpen
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
              }
            />
          )}
          <span
            className="text-[12px] font-medium"
            style={{ color: 'var(--ds-text-subtlest)' }}
          >
            {t('popup.ticketPaneLabel')}
          </span>
        </div>
        {openQueueInJiraUrl && (
          <AdsButton
            appearance="default"
            spacing="compact"
            onClick={onOpenQueueInJira}
            iconAfter={
              <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            }
          >
            {hasQueueJql ? t('popup.openQueueInJira') : t('common.openJira')}
          </AdsButton>
        )}
      </div>
      <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-2.5">
        <div
          className="w-11 h-11 rounded-[10px] flex items-center justify-center"
          style={{
            backgroundColor: 'var(--ds-surface-sunken)',
            border: '1px solid var(--ds-border)',
          }}
        >
          <Inbox
            className="w-5 h-5 block"
            strokeWidth={1.7}
            style={{ color: 'var(--ds-icon-subtle)' }}
            aria-hidden="true"
          />
        </div>
        <p className="text-[13px] font-semibold m-0" style={{ color: 'var(--ds-text)' }}>
          {t('popup.noTicketSelected')}
        </p>
        <p className="text-[12px] m-0 max-w-[260px]" style={{ color: 'var(--ds-text-subtle)' }}>
          {t('popup.noTicketSelectedHint')}
        </p>
      </div>
    </div>
  );
}
