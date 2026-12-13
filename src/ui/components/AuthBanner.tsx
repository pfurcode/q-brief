import { useI18n } from '../../core/i18n/index.tsx';
import {
  normalizeSiteUrl,
  type AuthMode,
  type SyncRuntimeState,
} from '../../core/storage/schema.ts';
import { AdsSectionMessage, type AdsSectionMessageAction } from './ads/index.ts';

export interface AuthBannerProps {
  syncState: SyncRuntimeState;
  siteBaseUrl?: string;
  authMode?: AuthMode;
  onOpenSettings?: () => void;
  onRetry: () => void;
  retrying?: boolean;
}

export function AuthBanner({
  syncState,
  siteBaseUrl,
  authMode = 'session',
  onOpenSettings,
  onRetry,
  retrying = false,
}: AuthBannerProps) {
  const { t } = useI18n();

  if (syncState.status === 'idle' || syncState.status === 'syncing') {
    return null;
  }

  const handleActionClick = () => {
    if (!retrying) {
      onRetry();
    }
  };

  let safeSiteUrl: string | null = null;
  if (siteBaseUrl) {
    try {
      safeSiteUrl = normalizeSiteUrl(siteBaseUrl);
    } catch {
      safeSiteUrl = null;
    }
  }

  if (syncState.status === 'auth_required') {
    const isApiToken = authMode === 'api_token';
    const actions: AdsSectionMessageAction[] = [
      ...(isApiToken && onOpenSettings
        ? [
            {
              key: 'open-settings',
              label: t('common.settings'),
              onClick: onOpenSettings,
            },
          ]
        : !isApiToken && safeSiteUrl
          ? [
              {
                key: 'open-jira',
                label: t('common.openJira'),
                href: safeSiteUrl,
                target: '_blank',
              },
            ]
          : []),
      {
        key: 'retry',
        label: retrying ? t('common.retrying') : t('common.retry'),
        disabled: retrying,
        onClick: handleActionClick,
      },
    ];

    return (
      <div
        className="px-3 py-2 border-b shrink-0"
        style={{
          backgroundColor: 'var(--ds-surface)',
          borderColor: 'var(--ds-border)',
        }}
      >
        <AdsSectionMessage
          appearance="error"
          title={isApiToken ? 'API token rejected' : t('auth.sessionExpiredTitle')}
          actions={actions}
        >
          <p className="m-0 text-[12px] leading-[18px]">
            {isApiToken
              ? 'Update your Atlassian email and API token in Settings, then retry.'
              : t('auth.sessionExpiredBody')}
          </p>
        </AdsSectionMessage>
      </div>
    );
  }

  if (syncState.status === 'rate_limited') {
    return (
      <div
        className="px-3 py-2 border-b shrink-0"
        style={{
          backgroundColor: 'var(--ds-surface)',
          borderColor: 'var(--ds-border)',
        }}
      >
        <AdsSectionMessage appearance="warning">
          <p className="m-0 text-[12px] leading-[18px]">{t('auth.rateLimitedBody')}</p>
        </AdsSectionMessage>
      </div>
    );
  }

  if (syncState.status === 'paused_off_hours') {
    return (
      <div
        className="px-3 py-2 border-b shrink-0"
        style={{
          backgroundColor: 'var(--ds-surface)',
          borderColor: 'var(--ds-border)',
        }}
      >
        <AdsSectionMessage
          appearance="information"
          actions={[
            {
              key: 'sync-now',
              label: retrying ? t('common.syncing') : t('common.syncNow'),
              disabled: retrying,
              onClick: handleActionClick,
            },
          ]}
        >
          <p className="m-0 text-[12px] leading-[18px]">{t('auth.pausedOffHoursBody')}</p>
        </AdsSectionMessage>
      </div>
    );
  }

  return (
    <div
      className="px-3 py-2 border-b shrink-0"
      style={{
        backgroundColor: 'var(--ds-surface)',
        borderColor: 'var(--ds-border)',
      }}
    >
      <AdsSectionMessage
        appearance="error"
        actions={[
          {
            key: 'retry',
            label: retrying ? t('common.retrying') : t('common.retry'),
            disabled: retrying,
            onClick: handleActionClick,
          },
        ]}
      >
        <p className="m-0 text-[12px] leading-[18px]">
          {syncState.lastError?.message || t('auth.syncErrorFallback')}
        </p>
      </AdsSectionMessage>
    </div>
  );
}
