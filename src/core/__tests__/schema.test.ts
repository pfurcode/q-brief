import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSyncConfig, updateSyncConfig } from '../storage/repo.ts';
import {
  DEFAULT_DISPLAY_OPTIONS,
  DEFAULT_LOCAL_STORAGE,
  DEFAULT_PAGE_SIZE,
  DEFAULT_SYNC_STORAGE,
  PAGE_SIZE_OPTIONS,
  SYNC_STORAGE_KEY,
  filterIssuesByEnabledSpaces,
  isSpaceEnabled,
  mergeDiscoveredSpaces,
  normalizeSiteUrl,
  sanitizeDisplayOptions,
  sanitizeSpaces,
  type IssueSummary,
  type SpaceConfig,
} from '../storage/schema.ts';

describe('normalizeSiteUrl', () => {
  it('accepts a bare subdomain and expands it to https://<sub >.atlassian.net', () => {
    expect(normalizeSiteUrl('acme')).toBe('https://acme.atlassian.net');
    expect(normalizeSiteUrl('  My-Team-01  ')).toBe('https://my-team-01.atlassian.net');
  });

  it('accepts a hostname without scheme', () => {
    expect(normalizeSiteUrl('acme.atlassian.net')).toBe('https://acme.atlassian.net');
    expect(normalizeSiteUrl('ACME.ATLASSIAN.NET/jira/your-work')).toBe(
      'https://acme.atlassian.net',
    );
  });

  it('accepts a full HTTPS URL and strips path, query, hash, and trailing slash', () => {
    expect(normalizeSiteUrl('https://acme.atlassian.net/')).toBe('https://acme.atlassian.net');
    expect(normalizeSiteUrl('https://acme.atlassian.net/jira/software/projects/ENG/boards/1?x=1#top')).toBe(
      'https://acme.atlassian.net',
    );
  });

  it('rejects empty input', () => {
    expect(() => normalizeSiteUrl('')).toThrow(/empty/i);
    expect(() => normalizeSiteUrl('   ')).toThrow(/empty/i);
  });

  it('rejects non-HTTPS schemes', () => {
    expect(() => normalizeSiteUrl('http://acme.atlassian.net')).toThrow(/https/i);
    expect(() => normalizeSiteUrl('javascript:alert(1)')).toThrow();
  });

  it('rejects non-atlassian.net hosts and spoofed domains', () => {
    expect(() => normalizeSiteUrl('https://jira.example.com')).toThrow(/atlassian\.net/i);
    expect(() => normalizeSiteUrl('https://acme.atlassian.net.evil.com')).toThrow(/atlassian\.net/i);
    expect(() => normalizeSiteUrl('https://atlassian.net')).toThrow(/atlassian\.net/i);
    expect(() => normalizeSiteUrl('https://a.b.atlassian.net')).toThrow(/invalid/i);
  });

  it('rejects invalid subdomains, ports, and embedded credentials', () => {
    expect(() => normalizeSiteUrl('-bad-subdomain')).toThrow(/invalid/i);
    expect(() => normalizeSiteUrl('https://acme.atlassian.net:8443')).toThrow(/port/i);
    expect(() => normalizeSiteUrl('https://user:pass@acme.atlassian.net')).toThrow(/credentials/i);
  });
});

describe('default storage schemas', () => {
  it('provides expected sync defaults', () => {
    expect(DEFAULT_SYNC_STORAGE.schemaVersion).toBe(1);
    expect(DEFAULT_SYNC_STORAGE.site).toBeNull();
    expect(DEFAULT_SYNC_STORAGE.spaces).toEqual([]);
    expect(DEFAULT_SYNC_STORAGE.polling.intervalMinutes).toBe(3);
    expect(DEFAULT_SYNC_STORAGE.workHours.days).toEqual([1, 2, 3, 4, 5]);
    expect(DEFAULT_SYNC_STORAGE.notifications.batchThreshold).toBe(3);
    expect(DEFAULT_SYNC_STORAGE.ui.theme).toBe('auto');
  });

  it('provides expected local defaults', () => {
    expect(DEFAULT_LOCAL_STORAGE.schemaVersion).toBe(1);
    expect(DEFAULT_LOCAL_STORAGE.currentUser).toBeNull();
    expect(DEFAULT_LOCAL_STORAGE.unreadKeys).toEqual([]);
    expect(DEFAULT_LOCAL_STORAGE.syncState.status).toBe('idle');
  });
});

function makeIssue(key: string, projectKey?: string): IssueSummary {
  return {
    id: `id-${key}`,
    key,
    summary: `Summary ${key}`,
    issueType: { name: 'Task' },
    status: { id: '1', name: 'Open', categoryKey: 'new' },
    projectKey: projectKey ?? key.split('-')[0] ?? 'ENG',
    updated: '2026-01-01T00:00:00Z',
    created: '2026-01-01T00:00:00Z',
  };
}

describe('space helpers', () => {
  const sampleSpaces: SpaceConfig[] = [
    { id: '1', key: 'ENG', name: 'Engineering', projectTypeKey: 'software', enabled: true },
    { id: '2', key: 'OPS', name: 'Operations', projectTypeKey: 'service_desk', enabled: false },
  ];

  it('isSpaceEnabled returns true when spaces is undefined or empty', () => {
    expect(isSpaceEnabled(undefined, 'ENG')).toBe(true);
    expect(isSpaceEnabled([], 'OPS')).toBe(true);
  });

  it('isSpaceEnabled matches project keys case-insensitively and defaults unknown keys to true', () => {
    expect(isSpaceEnabled(sampleSpaces, 'eng')).toBe(true);
    expect(isSpaceEnabled(sampleSpaces, '  ops  ')).toBe(false);
    expect(isSpaceEnabled(sampleSpaces, 'OPS')).toBe(false);
    expect(isSpaceEnabled(sampleSpaces, 'UNKNOWN')).toBe(true);
    expect(isSpaceEnabled(sampleSpaces, '')).toBe(true);
  });

  it('filterIssuesByEnabledSpaces excludes issues from disabled spaces only', () => {
    const issues = [
      makeIssue('ENG-1', 'ENG'),
      makeIssue('OPS-2', 'ops'),
      makeIssue('NEW-3', 'NEW'),
    ];

    expect(filterIssuesByEnabledSpaces(issues, [])).toHaveLength(3);
    expect(filterIssuesByEnabledSpaces(issues, undefined)).toHaveLength(3);

    const filtered = filterIssuesByEnabledSpaces(issues, sampleSpaces);
    expect(filtered.map((i) => i.key)).toEqual(['ENG-1', 'NEW-3']);
  });

  it('mergeDiscoveredSpaces preserves user enabled toggles, normalizes keys, omits avatarUrl, deduplicates, and sorts by name', () => {
    const existing: SpaceConfig[] = [
      { id: '1', key: 'ops', name: 'Old Ops Name', enabled: false },
      { id: '99', key: 'REMOVED', name: 'Deleted Project', enabled: false },
    ];
    const discovered = [
      { id: '3', key: 'zeta', name: 'Zeta Space', projectTypeKey: 'software' },
      { id: '1', key: 'OPS', name: 'alpha ops', projectTypeKey: 'service_desk', avatarUrl: 'https://acme.atlassian.net/ops.png' },
      { id: '2', key: 'eng', name: 'Beta Engineering' },
      { id: '1-dup', key: 'ops', name: 'Duplicate Ops' },
    ];

    const merged = mergeDiscoveredSpaces(existing, discovered);
    expect(merged).toEqual([
      {
        id: '1',
        key: 'OPS',
        name: 'alpha ops',
        projectTypeKey: 'service_desk',
        enabled: false,
      },
      {
        id: '2',
        key: 'ENG',
        name: 'Beta Engineering',
        enabled: true,
      },
      {
        id: '3',
        key: 'ZETA',
        name: 'Zeta Space',
        projectTypeKey: 'software',
        enabled: true,
      },
    ]);
    expect(merged[0]).not.toHaveProperty('avatarUrl');
  });

  it('sanitizeSpaces drops malformed entries, strips avatarUrl, deduplicates by key, and defaults enabled to true', () => {
    expect(sanitizeSpaces(null)).toEqual([]);
    expect(sanitizeSpaces('not-an-array')).toEqual([]);

    const sanitized = sanitizeSpaces([
      null,
      'bad',
      { id: '', key: 'BAD', name: 'Missing id' },
      { id: '1', key: '  ', name: 'Missing key' },
      { id: '2', key: 'eng', name: ' Engineering ', projectTypeKey: 'software', avatarUrl: 'https://acme.atlassian.net/very-long-avatar-url.png', enabled: false },
      { id: '2-dup', key: 'ENG', name: 'Duplicate Eng', enabled: true },
      { id: '3', key: 'ops', name: 'Operations', enabled: 'yes' },
    ]);

    expect(sanitized).toEqual([
      { id: '2', key: 'ENG', name: 'Engineering', projectTypeKey: 'software', enabled: false },
      { id: '3', key: 'OPS', name: 'Operations', enabled: true },
    ]);
    expect(sanitized[0]).not.toHaveProperty('avatarUrl');
  });
});

describe('sync storage repo spaces backward-compatibility & site change reset', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubChromeSyncStorage(initial: Record<string, unknown>) {
    const store: Record<string, unknown> = { ...initial };
    vi.stubGlobal('chrome', {
      storage: {
        sync: {
          get: vi.fn(async (keys: string | string[]) => {
            const list = Array.isArray(keys) ? keys : [keys];
            const out: Record<string, unknown> = {};
            for (const k of list) {
              if (k in store) {
                out[k] = store[k];
              }
            }
            return out;
          }),
          set: vi.fn(async (items: Record<string, unknown>) => {
            Object.assign(store, items);
          }),
          remove: vi.fn(async (keys: string | string[]) => {
            for (const k of Array.isArray(keys) ? keys : [keys]) {
              delete store[k];
            }
          }),
        },
      },
    });
    return store;
  }

  it('defaults spaces to [] when missing in legacy stored sync data', async () => {
    stubChromeSyncStorage({
      [SYNC_STORAGE_KEY]: {
        schemaVersion: 1,
        site: { id: 'site-1', baseUrl: 'https://acme.atlassian.net', authMode: 'session' },
        queues: [],
      },
    });

    const config = await getSyncConfig();
    expect(config.spaces).toEqual([]);
    expect(config.ui.display).toEqual(DEFAULT_DISPLAY_OPTIONS);
  });

  it('sanitizes partial or invalid display options back to defaults', () => {
    expect(DEFAULT_PAGE_SIZE).toBe(25);
    expect(PAGE_SIZE_OPTIONS).toEqual([10, 25, 50, 100]);
    expect(DEFAULT_DISPLAY_OPTIONS.pageSize).toBe(25);

    expect(sanitizeDisplayOptions(undefined)).toEqual(DEFAULT_DISPLAY_OPTIONS);
    expect(sanitizeDisplayOptions('invalid')).toEqual(DEFAULT_DISPLAY_OPTIONS);
    expect(
      sanitizeDisplayOptions({
        showLabels: false,
        listShowAssignee: false,
        showReporter: 'yes',
      }),
    ).toEqual({
      ...DEFAULT_DISPLAY_OPTIONS,
      showLabels: false,
      listShowAssignee: false,
    });
  });

  it('normalizes and clamps pageSize in sanitizeDisplayOptions', () => {
    expect(sanitizeDisplayOptions({ pageSize: 50 }).pageSize).toBe(50);
    expect(sanitizeDisplayOptions({ pageSize: 24.6 }).pageSize).toBe(25);
    expect(sanitizeDisplayOptions({ pageSize: 3 }).pageSize).toBe(10);
    expect(sanitizeDisplayOptions({ pageSize: -10 }).pageSize).toBe(10);
    expect(sanitizeDisplayOptions({ pageSize: 250 }).pageSize).toBe(100);
    expect(sanitizeDisplayOptions({ pageSize: Number.NaN }).pageSize).toBe(25);
    expect(sanitizeDisplayOptions({ pageSize: Number.POSITIVE_INFINITY }).pageSize).toBe(25);
    expect(sanitizeDisplayOptions({ pageSize: '50' }).pageSize).toBe(25);
  });

  it('resets spaces to [] when connected site changes or disconnects, but keeps them on same-site updates', async () => {
    const existingSpaces: SpaceConfig[] = [
      { id: '1', key: 'ENG', name: 'Engineering', enabled: false },
    ];
    stubChromeSyncStorage({
      [SYNC_STORAGE_KEY]: {
        ...DEFAULT_SYNC_STORAGE,
        site: { id: 'site-a', baseUrl: 'https://acme.atlassian.net', authMode: 'session' },
        spaces: existingSpaces,
      },
    });

    // Same site authMode update preserves spaces
    const sameSite = await updateSyncConfig((prev) => ({
      ...prev,
      site: { id: 'site-a', baseUrl: 'https://acme.atlassian.net', authMode: 'api_token' },
    }));
    expect(sameSite.spaces).toEqual(existingSpaces);

    // Switching to another site resets spaces
    const switched = await updateSyncConfig((prev) => ({
      ...prev,
      site: { id: 'site-b', baseUrl: 'https://beta.atlassian.net', authMode: 'session' },
    }));
    expect(switched.spaces).toEqual([]);

    // Setting spaces on site-b then disconnecting resets spaces
    await updateSyncConfig((prev) => ({
      ...prev,
      spaces: [{ id: '2', key: 'BETA', name: 'Beta', enabled: false }],
    }));
    const disconnected = await updateSyncConfig((prev) => ({
      ...prev,
      site: null,
    }));
    expect(disconnected.spaces).toEqual([]);
  });
});
