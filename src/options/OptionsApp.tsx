import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
} from 'react';
import {
  BookOpen,
  Database,
  Download,
  Eye,
  Globe,
  Layers,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { I18nProvider, useI18n } from '../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../core/messaging/bus';
import {
  getLocalState,
  getSyncConfig,
  setSyncConfig as persistSyncConfig,
  subscribeStorage,
  updateLocalState,
} from '../core/storage/repo';
import {
  DEFAULT_LOCAL_STORAGE,
  DEFAULT_SYNC_STORAGE,
  mergeAssetLabels,
  mergeFieldAssetIds,
  normalizeSiteUrl,
  sanitizeAssetLabels,
  sanitizeCustomFields,
  sanitizeDisplayOptions,
  sanitizeFieldAssetIds,
  sanitizeSpaces,
  type LocalStorageSchema,
  type SyncStorageSchema,
} from '../core/storage/schema';
import { AdsButton, AdsIconButton, AdsLozenge, AdsSectionMessage } from '../ui/components/ads';
import { HelpSection } from '../ui/components/HelpModal';
import { applyTheme } from '../ui/theme';
import { ConnectionSection } from './ConnectionSection';
import { CustomFieldsSection } from './CustomFieldsSection';
import { DisplaySection } from './DisplaySection';
import { OnboardingChecklist } from './OnboardingChecklist';
import { ScheduleSection } from './ScheduleSection';
import { SpacesSection } from './SpacesSection';
import {
  buildSidebarNavItems,
  formatSpokeHash,
  resolveInitialSpoke,
  type SettingsSpokeId,
  type SpokeNavItem,
} from './spokes';

const SPOKE_ICONS: Record<SettingsSpokeId, typeof Globe> = {
  connection: Globe,
  spaces: Layers,
  display: Eye,
  'custom-fields': Database,
  preferences: SlidersHorizontal,
  help: BookOpen,
};

function formatHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return baseUrl;
  }
}

function getLicensesUrl(): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL('THIRD_PARTY_LICENSES.txt');
  }
  return '/THIRD_PARTY_LICENSES.txt';
}

function isPlainLeftClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function OptionsApp() {
  const [syncConfig, setSyncConfig] = useState<SyncStorageSchema>(DEFAULT_SYNC_STORAGE);
  const [localState, setLocalState] = useState<LocalStorageSchema>(DEFAULT_LOCAL_STORAGE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;

    void Promise.all([getSyncConfig(), getLocalState()]).then(([sync, local]) => {
      if (!active) return;
      setSyncConfig(sync);
      setLocalState(local);
      applyTheme(sync.ui.theme);
      setLoaded(true);
    });

    const unsubscribe = subscribeStorage(
      (nextSync) => {
        setSyncConfig(nextSync);
        applyTheme(nextSync.ui.theme);
      },
      (nextLocal) => {
        setLocalState(nextLocal);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return (
    <I18nProvider setting={syncConfig.ui.locale}>
      <OptionsContent
        syncConfig={syncConfig}
        localState={localState}
        loaded={loaded}
        setSyncConfig={setSyncConfig}
      />
    </I18nProvider>
  );
}

function OptionsContent({
  syncConfig,
  localState,
  loaded,
  setSyncConfig,
}: {
  syncConfig: SyncStorageSchema;
  localState: LocalStorageSchema;
  loaded: boolean;
  setSyncConfig: (next: SyncStorageSchema) => void;
}) {
  const { t } = useI18n();
  const [syncing, setSyncing] = useState(false);
  const [activeSpoke, setActiveSpoke] = useState<SettingsSpokeId>(() =>
    typeof window !== 'undefined' ? resolveInitialSpoke(window.location.hash) : 'connection',
  );
  const [portabilityMessage, setPortabilityMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeSpokeRef = useRef<SettingsSpokeId>(activeSpoke);

  useEffect(() => {
    activeSpokeRef.current = activeSpoke;
  }, [activeSpoke]);

  const navItems = useMemo(
    () =>
      buildSidebarNavItems(syncConfig, localState, {
        preferencesTitle: t('options.preferences'),
        notConnected: t('common.notConnected'),
        t,
      }),
    [syncConfig, localState, t],
  );

  const settingsNavItems = useMemo(
    () => navItems.filter((item) => item.group === 'settings'),
    [navItems],
  );
  const resourceNavItems = useMemo(
    () => navItems.filter((item) => item.group === 'resources'),
    [navItems],
  );
  const activeNavItem = useMemo(
    () => navItems.find((item) => item.id === activeSpoke) ?? navItems[0],
    [navItems, activeSpoke],
  );

  useEffect(() => {
    const baseTitle = t('options.title');
    document.title = activeNavItem ? `${activeNavItem.title} | ${baseTitle}` : baseTitle;
  }, [activeNavItem, t]);

  const selectSpoke = useCallback((nextSpoke: SettingsSpokeId, pushHistory = true) => {
    if (nextSpoke === activeSpokeRef.current) return;
    if (pushHistory && typeof window !== 'undefined') {
      window.history.pushState(null, '', formatSpokeHash(nextSpoke));
    }
    setActiveSpoke(nextSpoke);
    if (typeof window !== 'undefined' && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  useEffect(() => {
    const handleLocationSync = () => {
      const next = resolveInitialSpoke(window.location.hash);
      if (next !== activeSpokeRef.current) {
        selectSpoke(next, false);
      }
    };

    window.addEventListener('popstate', handleLocationSync);
    window.addEventListener('hashchange', handleLocationSync);
    return () => {
      window.removeEventListener('popstate', handleLocationSync);
      window.removeEventListener('hashchange', handleLocationSync);
    };
  }, [selectSpoke]);

  const handleExportSettings = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      schemaVersion: 1,
      site: syncConfig.site,
      queues: syncConfig.queues,
      spaces: syncConfig.spaces ?? [],
      customFields: syncConfig.customFields ?? [],
      assetLabels: localState.assetLabels ?? {},
      fieldAssetIds: localState.fieldAssetIds ?? {},
      ...(localState.assetsWorkspaceId ? { assetsWorkspaceId: localState.assetsWorkspaceId } : {}),
      polling: syncConfig.polling,
      workHours: syncConfig.workHours,
      notifications: syncConfig.notifications,
      ui: syncConfig.ui,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'q-brief-settings.json';
    link.click();
    URL.revokeObjectURL(url);
    setPortabilityMessage({
      kind: 'success',
      text: t('options.exportedToast'),
    });
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<SyncStorageSchema> & {
        assetLabels?: Record<string, string>;
        fieldAssetIds?: Record<string, string[]>;
        assetsWorkspaceId?: string;
      };
      if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1) {
        throw new Error(t('options.invalidSettingsFile'));
      }
      if (parsed.site?.baseUrl) {
        parsed.site = {
          ...parsed.site,
          baseUrl: normalizeSiteUrl(parsed.site.baseUrl),
        };
      }
      const next: SyncStorageSchema = {
        schemaVersion: 1,
        site: parsed.site ?? syncConfig.site,
        queues: Array.isArray(parsed.queues) ? parsed.queues : syncConfig.queues,
        spaces: Array.isArray(parsed.spaces)
          ? sanitizeSpaces(parsed.spaces)
          : (syncConfig.spaces ?? []),
        customFields: Array.isArray(parsed.customFields)
          ? sanitizeCustomFields(parsed.customFields)
          : (syncConfig.customFields ?? []),
        polling: parsed.polling ?? syncConfig.polling,
        workHours: parsed.workHours ?? syncConfig.workHours,
        notifications: parsed.notifications ?? syncConfig.notifications,
        ui: {
          ...syncConfig.ui,
          ...(parsed.ui ?? {}),
          display: sanitizeDisplayOptions(parsed.ui?.display ?? syncConfig.ui.display),
        },
      };
      await persistSyncConfig(next);
      const importedAssets = sanitizeAssetLabels(parsed.assetLabels);
      const importedFieldAssets = sanitizeFieldAssetIds(parsed.fieldAssetIds);
      const importedWsId =
        typeof parsed.assetsWorkspaceId === 'string' && parsed.assetsWorkspaceId.trim()
          ? parsed.assetsWorkspaceId.trim()
          : null;
      if (
        Object.keys(importedAssets).length > 0 ||
        Object.keys(importedFieldAssets).length > 0 ||
        importedWsId
      ) {
        await updateLocalState((prev) => ({
          ...prev,
          ...(Object.keys(importedAssets).length > 0
            ? {
                assetLabels: mergeAssetLabels(prev.assetLabels, importedAssets),
                assetsLookupForbidden: false,
              }
            : {}),
          ...(Object.keys(importedFieldAssets).length > 0
            ? { fieldAssetIds: mergeFieldAssetIds(prev.fieldAssetIds, importedFieldAssets) }
            : {}),
          ...(importedWsId && !prev.assetsWorkspaceId ? { assetsWorkspaceId: importedWsId } : {}),
        }));
      }
      setSyncConfig(next);
      applyTheme(next.ui.theme);
      setPortabilityMessage({
        kind: 'success',
        text: t('options.importedSummary', {
          queues: next.queues.length,
          spaces: next.spaces.length,
          fields: next.customFields.length,
        }),
      });
      if (next.site) {
        void sendRuntimeMessage({ type: 'POLL_NOW' });
      }
    } catch (err) {
      setPortabilityMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : t('options.importFailed'),
      });
    }
  };

  const handleSyncNow = async () => {
    if (!syncConfig.site || syncing) return;
    setSyncing(true);
    try {
      const res = await sendRuntimeMessage<LocalStorageSchema['syncState']>({ type: 'POLL_NOW' });
      if (!res.ok) {
        setPortabilityMessage({
          kind: 'error',
          text: res.error.message || 'Sync failed. Check your Jira connection.',
        });
        return;
      }
      const status = res.data?.status;
      if (status === 'auth_required') {
        setPortabilityMessage({
          kind: 'error',
          text:
            res.data.lastError?.message ||
            'Authentication required. Sign in to Jira or check your API token.',
        });
      } else if (status === 'rate_limited') {
        setPortabilityMessage({
          kind: 'error',
          text: res.data.lastError?.message || 'Rate limited by Jira. Retrying automatically.',
        });
      } else if (status === 'error') {
        setPortabilityMessage({
          kind: 'error',
          text: res.data.lastError?.message || 'Sync failed. Check your Jira connection.',
        });
      } else {
        setPortabilityMessage({ kind: 'success', text: 'Queues synced.' });
      }
    } finally {
      setSyncing(false);
    }
  };

  const renderSidebarItem = (item: SpokeNavItem) => {
    const Icon = SPOKE_ICONS[item.id];
    const isActive = activeSpoke === item.id;
    return (
      <li key={item.id} className="shrink-0 md:shrink">
        <a
          href={formatSpokeHash(item.id)}
          aria-current={isActive ? 'page' : undefined}
          onClick={(event) => {
            if (!isPlainLeftClick(event)) return;
            event.preventDefault();
            selectSpoke(item.id);
          }}
          className="qbrief-sidebar-link"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.title}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0">
            {item.statusDot === 'connected' && (
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[var(--ds-background-success-bold,#1f845a)]"
              />
            )}
            {item.badgeText && (
              <AdsLozenge appearance={item.badgeAppearance ?? 'default'} size="compact">
                {item.badgeText}
              </AdsLozenge>
            )}
          </span>
        </a>
      </li>
    );
  };

  const isBusySyncing = syncing || localState.syncState.status === 'syncing';
  const connectedHost = syncConfig.site ? formatHost(syncConfig.site.baseUrl) : null;
  const version =
    typeof chrome !== 'undefined' && chrome.runtime?.getManifest
      ? chrome.runtime.getManifest().version
      : '2.1.0';

  return (
    <div className="min-h-screen flex flex-col bg-[var(--ds-surface-sunken,#f7f8f9)] text-[var(--ds-text,#172b4d)]">
      {/* Persistent sticky header */}
      <header className="sticky top-0 z-10 border-b border-[var(--ds-border,#091e4224)] ads-sticky-header">
        <div className="max-w-[1200px] mx-auto px-[var(--options-frame-inset)] h-15 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[6px] flex items-center justify-center font-bold text-sm shrink-0 bg-[var(--ds-background-brand-bold,#0c66e4)] text-[var(--ds-text-inverse,#ffffff)]">
              Q
            </div>
            <h1 className="text-[16px] font-semibold leading-none tracking-[-0.01em] text-[var(--ds-text,#172b4d)] truncate m-0">
              {t('options.title')}
            </h1>
            <span className="hidden sm:inline-flex shrink-0">
              <AdsLozenge appearance="default">v{version}</AdsLozenge>
            </span>
            {connectedHost ? (
              <span
                title={connectedHost}
                className="hidden md:inline-flex items-center gap-1.5 text-xs text-[var(--ds-text-subtle,#44546f)] pl-2.5 border-l border-[var(--ds-border,#091e4224)] truncate max-w-[240px]"
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0 bg-[var(--ds-background-success-bold,#1f845a)]"
                />
                <span className="truncate">{connectedHost}</span>
              </span>
            ) : (
              <span className="hidden md:inline-flex pl-2.5 border-l border-[var(--ds-border,#091e4224)]">
                <AdsLozenge appearance="default">{t('common.notConnected')}</AdsLozenge>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <AdsButton
              appearance="subtle"
              className="!px-2 sm:!px-3"
              iconBefore={<Download className="w-3.5 h-3.5 shrink-0" />}
              onClick={handleExportSettings}
              title={t('options.exportTooltip')}
              aria-label={t('common.export')}
            >
              <span className="hidden sm:inline">{t('common.export')}</span>
            </AdsButton>
            <AdsButton
              appearance="subtle"
              className="!px-2 sm:!px-3"
              iconBefore={<Upload className="w-3.5 h-3.5 shrink-0" />}
              onClick={() => fileInputRef.current?.click()}
              title={t('options.importTooltip')}
              aria-label={t('common.import')}
            >
              <span className="hidden sm:inline">{t('common.import')}</span>
            </AdsButton>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
              aria-label={t('options.importAria')}
            />
            <AdsButton
              appearance="default"
              isDisabled={!syncConfig.site || isBusySyncing}
              isLoading={isBusySyncing}
              iconBefore={<RefreshCw className="w-3.5 h-3.5 shrink-0" />}
              onClick={() => void handleSyncNow()}
            >
              {t('common.syncNow')}
            </AdsButton>
          </div>
        </div>
      </header>

      <div className="flex-1 w-full max-w-[1200px] mx-auto px-[var(--options-frame-inset)] py-6 sm:py-7 flex flex-col gap-5">
        {portabilityMessage && (
          <AdsSectionMessage
            appearance={portabilityMessage.kind === 'error' ? 'error' : 'success'}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="m-0 text-xs">{portabilityMessage.text}</p>
              <AdsIconButton
                appearance="subtle"
                spacing="compact"
                label={t('common.dismissMessage')}
                icon={<X className="w-3.5 h-3.5 shrink-0" />}
                onClick={() => setPortabilityMessage(null)}
              />
            </div>
          </AdsSectionMessage>
        )}

        {!loaded ? (
          <div className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] p-10 flex items-center justify-center gap-2.5 text-xs text-[var(--ds-text-subtle,#44546f)]">
            <Loader2 className="w-4 h-4 shrink-0 animate-spin text-[var(--ds-icon-brand,#0c66e4)]" />
            <span>{t('options.loading')}</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-6 lg:gap-8 items-start flex-1">
            {/* Left Sidebar Navigation */}
            <aside className="md:sticky md:top-[84px]">
              <nav
                aria-label={t('options.settingsNavAria')}
                className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] p-2 flex md:flex-col gap-1 overflow-x-auto"
              >
                <div className="hidden md:block px-3 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ds-text-subtlest,#626f86)]">
                  {t('options.settingsGroup')}
                </div>
                <ul className="list-none m-0 p-0 flex md:flex-col gap-1">
                  {settingsNavItems.map(renderSidebarItem)}
                </ul>

                <div
                  aria-hidden="true"
                  className="hidden md:block my-2 border-t border-[var(--ds-border,#091e4224)]"
                />

                <div className="hidden md:block px-3 pt-0.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ds-text-subtlest,#626f86)]">
                  {t('options.resourcesGroup')}
                </div>
                <ul className="list-none m-0 p-0 flex md:flex-col gap-1">
                  {resourceNavItems.map(renderSidebarItem)}
                </ul>
              </nav>
            </aside>

            {/* Right Active Section Items */}
            <main className="min-w-0 flex flex-col gap-5">
              <OnboardingChecklist
                syncConfig={syncConfig}
                onOpenHelp={() => selectSpoke('help')}
                onNavigateSpoke={(spoke) => selectSpoke(spoke)}
              />

              {activeSpoke === 'connection' && (
                <ConnectionSection
                  syncConfig={syncConfig}
                  localState={localState}
                  onSyncConfigChange={setSyncConfig}
                />
              )}

              {activeSpoke === 'spaces' && (
                <SpacesSection
                  syncConfig={syncConfig}
                  onSyncConfigChange={setSyncConfig}
                  onOpenConnection={() => selectSpoke('connection')}
                />
              )}

              {activeSpoke === 'display' && (
                <DisplaySection
                  syncConfig={syncConfig}
                  onSyncConfigChange={setSyncConfig}
                />
              )}

              {activeSpoke === 'custom-fields' && (
                <CustomFieldsSection
                  syncConfig={syncConfig}
                  localState={localState}
                  onSyncConfigChange={setSyncConfig}
                  onOpenConnection={() => selectSpoke('connection')}
                />
              )}

              {activeSpoke === 'preferences' && (
                <ScheduleSection
                  syncConfig={syncConfig}
                  onSyncConfigChange={setSyncConfig}
                />
              )}

              {activeSpoke === 'help' && <HelpSection id="qbrief-help" />}
            </main>
          </div>
        )}

        {/* Legal & attribution footer strip */}
        <footer className="mt-auto pt-4 pb-2 border-t border-[var(--ds-border,#091e4224)] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-[var(--ds-text-subtlest,#626f86)]">
          <p className="m-0">{t('options.disclaimer')}</p>
          <div className="flex items-center gap-2 shrink-0">
            <span>MIT License</span>
            <span aria-hidden="true">·</span>
            <a
              href={getLicensesUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--ds-link,#0c66e4)] hover:underline rounded-[2px] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-2"
            >
              {t('options.thirdPartyLicenses')}
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
