import { useEffect, useMemo, useState } from 'react';
import { Compass, Layers, RefreshCw, Search, X } from 'lucide-react';
import { useI18n } from '../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../core/messaging/bus';
import { getProjectAvatars, mergeProjectAvatars } from '../core/storage/projectAvatars';
import { updateSyncConfig } from '../core/storage/repo';
import {
  mergeDiscoveredSpaces,
  type SpaceConfig,
  type SyncStorageSchema,
} from '../core/storage/schema';
import {
  AdsButton,
  AdsIconButton,
  AdsLozenge,
  AdsSectionMessage,
  AdsTextField,
  type AdsLozengeAppearance,
} from '../ui/components/ads';
import { ProjectLogo } from '../ui/components/ProjectLogo';

interface SpacesSectionProps {
  syncConfig: SyncStorageSchema;
  onSyncConfigChange: (next: SyncStorageSchema) => void;
  onOpenConnection?: () => void;
}

export function SpacesSection({
  syncConfig,
  onSyncConfigChange,
  onOpenConnection,
}: SpacesSectionProps) {
  const { t } = useI18n();
  const [discovering, setDiscovering] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [projectAvatars, setProjectAvatars] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const spaces = useMemo(() => syncConfig.spaces ?? [], [syncConfig.spaces]);
  const enabledCount = useMemo(
    () => spaces.reduce((acc, s) => acc + (s.enabled ? 1 : 0), 0),
    [spaces],
  );
  const totalCount = spaces.length;
  const connectedSiteId = syncConfig.site?.id ?? null;

  useEffect(() => {
    setSearchQuery('');
    setStatusMessage(null);
    let cancelled = false;
    void getProjectAvatars(connectedSiteId).then((avatars) => {
      if (!cancelled) {
        setProjectAvatars(avatars);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [connectedSiteId]);

  const filteredSpaces = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) return spaces;
    return spaces.filter(
      (space) =>
        space.key.toLowerCase().includes(trimmed) ||
        space.name.toLowerCase().includes(trimmed) ||
        (space.projectTypeKey ?? '').toLowerCase().includes(trimmed),
    );
  }, [spaces, searchQuery]);

  const handleDiscoverSpaces = async () => {
    if (!syncConfig.site || discovering) return;
    setDiscovering(true);
    setStatusMessage(null);

    try {
      const response = await sendRuntimeMessage<Omit<SpaceConfig, 'enabled'>[]>({
        type: 'DISCOVER_SPACES',
        siteId: syncConfig.site.id,
      });

      if (!response.ok) {
        setStatusMessage({
          kind: 'error',
          text: response.error.message || t('spaces.discoverError'),
        });
        return;
      }

      const discovered = Array.isArray(response.data) ? response.data : [];
      const incomingAvatars: Record<string, string> = {};
      for (const space of discovered) {
        if (space.avatarUrl) {
          incomingAvatars[space.key.trim().toUpperCase()] = space.avatarUrl;
        }
      }
      if (Object.keys(incomingAvatars).length > 0) {
        const mergedAvatars = await mergeProjectAvatars(syncConfig.site.id, incomingAvatars);
        setProjectAvatars((prev) => ({ ...prev, ...incomingAvatars, ...mergedAvatars }));
      }
      const next = await updateSyncConfig((prev) => ({
        ...prev,
        spaces: mergeDiscoveredSpaces(prev.spaces, discovered),
      }));
      onSyncConfigChange(next);
      setStatusMessage({
        kind: 'success',
        text:
          discovered.length === 0
            ? 'No Jira spaces were returned for your account.'
            : t('spaces.syncedCount', { count: discovered.length }),
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unexpected error while discovering spaces.',
      });
    } finally {
      setDiscovering(false);
    }
  };

  const handleToggleSpace = async (spaceId: string) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      spaces: (prev.spaces ?? []).map((s) =>
        s.id === spaceId ? { ...s, enabled: !s.enabled } : s,
      ),
    }));
    onSyncConfigChange(next);
  };

  const handleSetAllSpaces = async (enabled: boolean) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      spaces: (prev.spaces ?? []).map((s) => ({ ...s, enabled })),
    }));
    onSyncConfigChange(next);
  };

  const summaryAppearance: AdsLozengeAppearance =
    enabledCount === 0 ? 'moved' : enabledCount === totalCount ? 'success' : 'inprogress';

  return (
    <section className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] px-[var(--options-card-inset)] py-5 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Layers className="w-4 h-4 shrink-0 text-[var(--ds-icon-brand,#0c66e4)]" />
          <h2 className="text-[15px] font-semibold text-[var(--ds-text,#172b4d)] m-0">
            {t('spaces.title')}
          </h2>
          {totalCount > 0 && (
            <AdsLozenge appearance={summaryAppearance}>
              {t('spaces.countBadge', { enabled: enabledCount, total: totalCount })}
            </AdsLozenge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {totalCount > 0 && (
            <>
              <AdsButton
                appearance="subtle"
                spacing="compact"
                className="gridline-subtle-lead sm:ml-0"
                isDisabled={enabledCount === totalCount}
                onClick={() => void handleSetAllSpaces(true)}
              >
                {t('common.enableAll')}
              </AdsButton>
              <AdsButton
                appearance="subtle"
                spacing="compact"
                isDisabled={enabledCount === 0}
                onClick={() => void handleSetAllSpaces(false)}
              >
                {t('common.disableAll')}
              </AdsButton>
            </>
          )}
          <AdsButton
            appearance="default"
            isLoading={discovering}
            isDisabled={!syncConfig.site || discovering}
            iconBefore={
              totalCount > 0 ? (
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Compass className="w-3.5 h-3.5 shrink-0" />
              )
            }
            onClick={() => void handleDiscoverSpaces()}
          >
            {totalCount > 0 ? t('common.refresh') : t('common.discover')}
          </AdsButton>
        </div>
      </div>

      {statusMessage && (
        <AdsSectionMessage appearance={statusMessage.kind === 'error' ? 'error' : 'success'}>
          <p className="m-0 text-xs">{statusMessage.text}</p>
        </AdsSectionMessage>
      )}

      {totalCount === 0 ? (
        <div className="rounded-[6px] border border-dashed border-[var(--ds-border,#091e4224)] px-5 py-5 flex flex-wrap items-center justify-between gap-3 text-xs leading-relaxed text-[var(--ds-text-subtle,#44546f)]">
          <span>
            {t('spaces.allTrackedNotice')}{' '}
            {syncConfig.site ? t('spaces.clickDiscoverHint') : t('spaces.connectToDiscoverHint')}
          </span>
          {!syncConfig.site && onOpenConnection && (
            <AdsButton appearance="default" spacing="compact" onClick={onOpenConnection}>
              {t('spaces.openConnection')}
            </AdsButton>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {enabledCount === 0 && (
            <AdsSectionMessage appearance="warning">
              <p className="m-0 text-xs">{t('spaces.allDisabledWarning')}</p>
            </AdsSectionMessage>
          )}

          {totalCount > 6 && (
            <AdsTextField
              isCompact
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault();
                  setSearchQuery('');
                }
              }}
              placeholder={t('spaces.searchPlaceholder')}
              aria-label={t('spaces.searchAria')}
              elemBeforeInput={
                <span
                  className="pl-2 inline-flex items-center pointer-events-none"
                  style={{ color: 'var(--ds-icon-subtle)' }}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </span>
              }
              elemAfterInput={
                searchQuery ? (
                  <span className="pr-0.5 inline-flex items-center">
                    <AdsIconButton
                      appearance="subtle"
                      spacing="compact"
                      onClick={() => setSearchQuery('')}
                      label={t('spaces.clearSearchAria')}
                      icon={<X className="w-3 h-3 shrink-0" aria-hidden="true" />}
                    />
                  </span>
                ) : undefined
              }
            />
          )}

          {filteredSpaces.length === 0 ? (
            <div className="rounded-[6px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] px-3.5 py-3 flex items-center justify-between gap-2 text-xs text-[var(--ds-text-subtle,#44546f)]">
              <span>{t('spaces.noMatches', { query: searchQuery })}</span>
              <AdsButton appearance="default" spacing="compact" onClick={() => setSearchQuery('')}>
                {t('common.clear')}
              </AdsButton>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredSpaces.map((space) => (
                <button
                  key={space.id}
                  type="button"
                  role="switch"
                  aria-checked={space.enabled}
                  aria-label={
                    space.enabled
                      ? t('spaces.toggleDisableAria', { name: space.name, key: space.key })
                      : t('spaces.toggleEnableAria', { name: space.name, key: space.key })
                  }
                  onClick={() => void handleToggleSpace(space.id)}
                  className={`text-left px-3.5 py-2.5 rounded-[6px] border flex items-center justify-between gap-2.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1 ${
                    space.enabled
                      ? 'border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] hover:bg-[var(--ds-surface-hovered,#f7f8f9)]'
                      : 'border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] opacity-65 hover:opacity-90'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <ProjectLogo
                      projectKey={space.key}
                      projectName={space.name}
                      avatarUrl={space.avatarUrl ?? projectAvatars[space.key.trim().toUpperCase()]}
                      size={24}
                    />
                    <span
                      className="inline-flex items-center justify-center h-6 px-2 rounded-[3px] font-mono text-[11px] font-semibold leading-none shrink-0"
                      style={{
                        backgroundColor: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.06))',
                        color: 'var(--ds-text, #172b4d)',
                      }}
                    >
                      {space.key}
                    </span>
                    <span
                      title={space.name}
                      className="text-[13px] font-medium text-[var(--ds-text,#172b4d)] truncate"
                    >
                      {space.name}
                    </span>
                  </div>

                  <span
                    aria-hidden="true"
                    className="relative inline-flex items-center w-8 h-4.5 rounded-full p-0.5 transition-colors shrink-0"
                    style={{
                      backgroundColor: space.enabled
                        ? 'var(--ds-background-brand-bold, #0c66e4)'
                        : 'var(--ds-background-neutral-bold, #626f86)',
                    }}
                  >
                    <span
                      className={`block w-3.5 h-3.5 rounded-full transition-transform ${
                        space.enabled ? 'translate-x-3.5' : 'translate-x-0'
                      }`}
                      style={{ backgroundColor: 'var(--ds-surface, #ffffff)' }}
                    />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
