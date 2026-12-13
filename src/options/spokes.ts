import type { MessageKey } from '../core/i18n/messages';
import {
  sanitizeDisplayOptions,
  type DisplayOptions,
  type LocalStorageSchema,
  type SyncStorageSchema,
} from '../core/storage/schema';
import type { AdsLozengeAppearance } from '../ui/components/ads';

export type SettingsSpokeId =
  | 'connection'
  | 'spaces'
  | 'display'
  | 'custom-fields'
  | 'preferences'
  | 'help';

export const DEFAULT_SETTINGS_SPOKE: SettingsSpokeId = 'connection';

export const SETTINGS_SPOKE_IDS: readonly SettingsSpokeId[] = [
  'connection',
  'spaces',
  'display',
  'custom-fields',
  'preferences',
  'help',
] as const;

const VALID_SPOKE_SET = new Set<string>(SETTINGS_SPOKE_IDS);

const DETAIL_DISPLAY_KEYS: readonly (keyof DisplayOptions)[] = [
  'showLabels',
  'showReporter',
  'showAssignee',
  'showPriority',
  'showDates',
  'showSlas',
  'showRelatedIssues',
  'showAttachments',
];

const LIST_DISPLAY_KEYS: readonly (keyof DisplayOptions)[] = [
  'listShowStatus',
  'listShowAssignee',
  'listShowPriority',
  'listShowUpdated',
];

export interface SpokeNavItem {
  id: SettingsSpokeId;
  group: 'settings' | 'resources';
  title: string;
  badgeText?: string;
  badgeAppearance?: AdsLozengeAppearance;
  statusDot?: 'connected' | 'disconnected';
  subtitle: string;
}

export function parseSpokeFromHash(hash: string): SettingsSpokeId | null {
  const cleaned = hash.replace(/^#/, '').trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === 'qbrief-help') return 'help';
  return VALID_SPOKE_SET.has(cleaned) ? (cleaned as SettingsSpokeId) : null;
}

export function resolveInitialSpoke(hash: string): SettingsSpokeId {
  return parseSpokeFromHash(hash) ?? DEFAULT_SETTINGS_SPOKE;
}

export function formatSpokeHash(spokeId: SettingsSpokeId): string {
  return `#${spokeId}`;
}

function formatHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return baseUrl;
  }
}

export function buildSidebarNavItems(
  syncConfig: SyncStorageSchema,
  localState: LocalStorageSchema,
  labels: {
    preferencesTitle: string;
    notConnected: string;
    t?: (key: MessageKey, vars?: Record<string, string | number>) => string;
  },
): SpokeNavItem[] {
  const tr = labels.t;
  const isConnected = Boolean(syncConfig.site);
  const host = syncConfig.site ? formatHost(syncConfig.site.baseUrl) : null;

  const spaces = syncConfig.spaces ?? [];
  const totalSpaces = spaces.length;
  const enabledSpacesCount = spaces.reduce((acc, s) => acc + (s.enabled ? 1 : 0), 0);

  const display = sanitizeDisplayOptions(syncConfig.ui.display);
  const displayTotal = DETAIL_DISPLAY_KEYS.length + LIST_DISPLAY_KEYS.length;
  const displayEnabled = [...DETAIL_DISPLAY_KEYS, ...LIST_DISPLAY_KEYS].reduce(
    (acc, key) => acc + (display[key] ? 1 : 0),
    0,
  );
  const displayCustomized = displayEnabled < displayTotal;

  const customFields = syncConfig.customFields ?? [];
  const enabledFieldsCount = customFields.reduce((acc, f) => acc + (f.enabled ? 1 : 0), 0);
  const assetLabelCount = Object.keys(localState.assetLabels ?? {}).length;

  return [
    {
      id: 'connection',
      group: 'settings',
      title: tr ? tr('options.spoke.connection') : 'Connection',
      statusDot: isConnected ? 'connected' : 'disconnected',
      badgeText: isConnected ? undefined : tr ? tr('options.spoke.setup') : 'Setup',
      badgeAppearance: isConnected ? undefined : 'inprogress',
      subtitle: host ?? labels.notConnected,
    },
    {
      id: 'spaces',
      group: 'settings',
      title: tr ? tr('options.spoke.spaces') : 'Jira spaces',
      badgeText: totalSpaces > 0 ? `${enabledSpacesCount}/${totalSpaces}` : undefined,
      badgeAppearance:
        totalSpaces === 0
          ? undefined
          : enabledSpacesCount === 0
            ? 'moved'
            : enabledSpacesCount === totalSpaces
              ? 'success'
              : 'inprogress',
      subtitle:
        totalSpaces > 0
          ? tr
            ? tr('options.spoke.spacesEnabled', {
                enabled: enabledSpacesCount,
                total: totalSpaces,
              })
            : `${enabledSpacesCount} of ${totalSpaces} enabled`
          : tr
            ? tr('options.spoke.allTracked')
            : 'All tracked',
    },
    {
      id: 'display',
      group: 'settings',
      title: tr ? tr('options.spoke.display') : 'Display',
      badgeText: displayCustomized ? `${displayEnabled}/${displayTotal}` : undefined,
      badgeAppearance: displayCustomized ? 'inprogress' : undefined,
      subtitle: tr
        ? tr('options.spoke.displayVisible', {
            enabled: displayEnabled,
            total: displayTotal,
          })
        : `${displayEnabled} of ${displayTotal} visible`,
    },
    {
      id: 'custom-fields',
      group: 'settings',
      title: tr ? tr('options.spoke.customFields') : 'Custom fields',
      badgeText:
        customFields.length > 0 ? `${enabledFieldsCount}/${customFields.length}` : undefined,
      badgeAppearance:
        customFields.length > 0 ? (enabledFieldsCount > 0 ? 'success' : 'default') : undefined,
      subtitle:
        assetLabelCount > 0
          ? tr
            ? tr('options.spoke.assetsLabelsCount', { count: assetLabelCount })
            : `${assetLabelCount} Assets labels`
          : tr
            ? tr('options.spoke.fieldsAssetsSubtitle')
            : 'Fields & Assets labels',
    },
    {
      id: 'preferences',
      group: 'settings',
      title: labels.preferencesTitle,
      badgeText: `${syncConfig.polling.intervalMinutes}m`,
      badgeAppearance: 'default',
      subtitle: syncConfig.notifications.enabled
        ? tr
          ? tr('options.spoke.alertsOn')
          : 'Alerts on'
        : tr
          ? tr('options.spoke.prefsSubtitle')
          : 'Theme, polling & alerts',
    },
    {
      id: 'help',
      group: 'resources',
      title: tr ? tr('options.spoke.helpTitle') : 'Help & Guide',
      badgeText: '6',
      badgeAppearance: 'default',
      subtitle: tr ? tr('options.spoke.helpSubtitle') : 'Setup, JQL, shortcuts & fixes',
    },
  ];
}
