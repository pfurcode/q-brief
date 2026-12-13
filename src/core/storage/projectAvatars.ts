const PROJECT_AVATARS_KEY = 'qbrief_project_avatars_v1';

interface StoredProjectAvatars {
  siteId: string;
  avatars: Record<string, string>;
}

function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeAvatarMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.trim().toUpperCase();
    const url = sanitizeAvatarUrl(v);
    if (key && url) {
      result[key] = url;
    }
  }
  return result;
}

/**
 * Reads cached Jira project logo URLs (keyed by uppercase projectKey) for a given site
 * from chrome.storage.local (kept out of chrome.storage.sync to preserve the 8 KB quota).
 */
export async function getProjectAvatars(siteId: string | null | undefined): Promise<Record<string, string>> {
  if (!siteId || typeof chrome === 'undefined' || !chrome.storage?.local) {
    return {};
  }
  try {
    const res = await chrome.storage.local.get(PROJECT_AVATARS_KEY);
    const stored = res[PROJECT_AVATARS_KEY] as Partial<StoredProjectAvatars> | undefined;
    if (!stored || stored.siteId !== siteId) {
      return {};
    }
    return sanitizeAvatarMap(stored.avatars);
  } catch {
    return {};
  }
}

/**
 * Merges newly discovered project logo URLs into chrome.storage.local for the active site.
 */
export async function mergeProjectAvatars(
  siteId: string | null | undefined,
  incoming: Record<string, string | undefined>,
): Promise<Record<string, string>> {
  if (!siteId || typeof chrome === 'undefined' || !chrome.storage?.local) {
    return {};
  }
  const cleanIncoming = sanitizeAvatarMap(incoming);
  if (Object.keys(cleanIncoming).length === 0) {
    return getProjectAvatars(siteId);
  }
  try {
    const existing = await getProjectAvatars(siteId);
    const merged = { ...existing, ...cleanIncoming };
    const changed = Object.entries(cleanIncoming).some(([k, v]) => existing[k] !== v);
    if (changed) {
      await chrome.storage.local.set({
        [PROJECT_AVATARS_KEY]: { siteId, avatars: merged } satisfies StoredProjectAvatars,
      });
    }
    return merged;
  } catch {
    return {};
  }
}
