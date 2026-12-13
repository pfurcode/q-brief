import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCAL_STORAGE,
  DEFAULT_SYNC_STORAGE,
  type LocalStorageSchema,
  type SyncStorageSchema,
} from '../../core/storage/schema';
import {
  buildSidebarNavItems,
  DEFAULT_SETTINGS_SPOKE,
  formatSpokeHash,
  parseSpokeFromHash,
  resolveInitialSpoke,
  SETTINGS_SPOKE_IDS,
} from '../spokes';

describe('options sidebar routing', () => {
  it('parses valid section hashes and aliases', () => {
    for (const id of SETTINGS_SPOKE_IDS) {
      expect(parseSpokeFromHash(`#${id}`)).toBe(id);
      expect(parseSpokeFromHash(id.toUpperCase())).toBe(id);
    }
    expect(parseSpokeFromHash('#qbrief-help')).toBe('help');
    expect(parseSpokeFromHash('')).toBeNull();
    expect(parseSpokeFromHash('#')).toBeNull();
    expect(parseSpokeFromHash('#unknown-section')).toBeNull();
  });

  it('falls back to the default section when hash is empty or unknown', () => {
    expect(resolveInitialSpoke('')).toBe(DEFAULT_SETTINGS_SPOKE);
    expect(resolveInitialSpoke('#invalid')).toBe(DEFAULT_SETTINGS_SPOKE);
    expect(resolveInitialSpoke('#help')).toBe('help');
    expect(resolveInitialSpoke('#qbrief-help')).toBe('help');
  });

  it('formats section hashes consistently', () => {
    expect(formatSpokeHash('help')).toBe('#help');
    expect(formatSpokeHash('custom-fields')).toBe('#custom-fields');
  });
});

describe('buildSidebarNavItems', () => {
  const labels = {
    preferencesTitle: 'Preferences',
    notConnected: 'Not connected',
  };

  it('groups settings and resources items and marks setup needed when disconnected', () => {
    const items = buildSidebarNavItems(DEFAULT_SYNC_STORAGE, DEFAULT_LOCAL_STORAGE, labels);
    expect(items).toHaveLength(6);
    expect(items.map((item) => item.id)).toEqual(SETTINGS_SPOKE_IDS);

    const connection = items.find((item) => item.id === 'connection');
    expect(connection?.group).toBe('settings');
    expect(connection?.statusDot).toBe('disconnected');
    expect(connection?.badgeText).toBe('Setup');

    const help = items.find((item) => item.id === 'help');
    expect(help?.group).toBe('resources');
    expect(help?.badgeText).toBe('6');
  });

  it('computes live sidebar badges for connected configuration', () => {
    const sync: SyncStorageSchema = {
      ...DEFAULT_SYNC_STORAGE,
      site: {
        id: 'acme',
        baseUrl: 'https://acme.atlassian.net',
        authMode: 'api_token',
      },
      spaces: [
        { id: '1', key: 'SUP', name: 'Support', enabled: true },
        { id: '2', key: 'ENG', name: 'Engineering', enabled: true },
        { id: '3', key: 'HR', name: 'HR', enabled: false },
      ],
      customFields: [
        {
          id: 'customfield_10057',
          label: 'Solution Group',
          kind: 'assets',
          enabled: true,
          showInList: false,
        },
        {
          id: 'customfield_10058',
          label: 'Region',
          kind: 'select',
          enabled: false,
          showInList: false,
        },
      ],
      polling: { intervalMinutes: 5 },
      notifications: {
        ...DEFAULT_SYNC_STORAGE.notifications,
        enabled: true,
      },
      ui: {
        ...DEFAULT_SYNC_STORAGE.ui,
        display: {
          ...DEFAULT_SYNC_STORAGE.ui.display,
          showLabels: false,
          listShowUpdated: false,
        },
      },
    };

    const local: LocalStorageSchema = {
      ...DEFAULT_LOCAL_STORAGE,
      currentUser: {
        accountId: 'acc-1',
        displayName: 'Jane Doe',
        jsmAvailable: true,
      },
      assetLabels: {
        'ws:1': 'Payments Core',
        'ws:2': 'Identity Platform',
      },
    };

    const items = buildSidebarNavItems(sync, local, labels);

    const connection = items.find((item) => item.id === 'connection');
    expect(connection?.statusDot).toBe('connected');
    expect(connection?.badgeText).toBeUndefined();
    expect(connection?.subtitle).toBe('acme.atlassian.net');

    const spaces = items.find((item) => item.id === 'spaces');
    expect(spaces?.badgeText).toBe('2/3');
    expect(spaces?.badgeAppearance).toBe('inprogress');

    const display = items.find((item) => item.id === 'display');
    expect(display?.badgeText).toBe('10/12');
    expect(display?.badgeAppearance).toBe('inprogress');

    const customFields = items.find((item) => item.id === 'custom-fields');
    expect(customFields?.badgeText).toBe('1/2');
    expect(customFields?.badgeAppearance).toBe('success');

    const prefs = items.find((item) => item.id === 'preferences');
    expect(prefs?.badgeText).toBe('5m');
  });
});
