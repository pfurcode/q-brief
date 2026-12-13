import { getLocalState, getSyncConfig } from '../core/storage/repo.ts';
import {
  isSpaceEnabled,
  type IssueSummary,
  type LocalStorageSchema,
  type SyncStorageSchema,
} from '../core/storage/schema.ts';
import { openOrFocusUrl, type OpenDisposition } from './tabs.ts';

const ISSUE_KEY_EXACT_RE = /^[A-Z][A-Z0-9_]*-\d+$/i;

export function escapeOmniboxXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function collectCachedIssues(
  sync: SyncStorageSchema,
  local: LocalStorageSchema,
): IssueSummary[] {
  const byKey = new Map<string, IssueSummary>();
  for (const queue of sync.queues) {
    if (!queue.enabled) continue;
    const snapshot = local.snapshots[queue.id];
    if (!snapshot) continue;
    for (const issue of snapshot.issues) {
      if (!isSpaceEnabled(sync.spaces, issue.projectKey)) continue;
      if (!byKey.has(issue.key)) {
        byKey.set(issue.key, issue);
      }
    }
  }
  return Array.from(byKey.values());
}

function scoreIssue(issue: IssueSummary, queryLower: string, unreadSet: Set<string>): number {
  const keyLower = issue.key.toLowerCase();
  const summaryLower = issue.summary.toLowerCase();
  const unreadBonus = unreadSet.has(issue.key) ? 5 : 0;

  if (!queryLower) {
    return 10 + unreadBonus;
  }
  if (keyLower === queryLower) {
    return 1000 + unreadBonus;
  }
  if (keyLower.startsWith(queryLower)) {
    return 500 + unreadBonus;
  }
  if (keyLower.includes(queryLower)) {
    return 300 + unreadBonus;
  }
  if (summaryLower.includes(queryLower)) {
    return 200 + unreadBonus;
  }

  const tokens = queryLower.split(/\s+/).filter(Boolean);
  if (
    tokens.length > 1 &&
    tokens.every((tok) => keyLower.includes(tok) || summaryLower.includes(tok))
  ) {
    return 150 + unreadBonus;
  }

  return 0;
}

export function buildOmniboxSuggestions(
  query: string,
  sync: SyncStorageSchema,
  local: LocalStorageSchema,
  maxResults = 6,
): chrome.omnibox.SuggestResult[] {
  if (!sync.site) {
    return [];
  }

  const trimmed = query.trim();
  const queryLower = trimmed.toLowerCase();
  const unreadSet = new Set(local.unreadKeys);
  const issues = collectCachedIssues(sync, local);

  const ranked = issues
    .map((issue) => ({
      issue,
      score: scoreIssue(issue, queryLower, unreadSet),
      updatedMs: Date.parse(issue.updated) || 0,
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.updatedMs - a.updatedMs)
    .slice(0, maxResults);

  return ranked.map(({ issue }) => {
    const safeKey = escapeOmniboxXml(issue.key);
    const safeSummary = escapeOmniboxXml(issue.summary);
    const safeStatus = escapeOmniboxXml(issue.status.name);
    const unreadTag = unreadSet.has(issue.key) ? ' <dim>• unread</dim>' : '';
    return {
      content: issue.key,
      description: `<match>${safeKey}</match> ${safeSummary} <dim>· ${safeStatus}</dim>${unreadTag}`,
    };
  });
}

export function resolveOmniboxDestination(
  text: string,
  siteBaseUrl: string | undefined,
): string | null {
  if (!siteBaseUrl) {
    return null;
  }
  const cleanBase = siteBaseUrl.replace(/\/+$/, '');
  const trimmed = text.trim();
  if (!trimmed) {
    return cleanBase;
  }
  if (ISSUE_KEY_EXACT_RE.test(trimmed)) {
    return `${cleanBase}/browse/${encodeURIComponent(trimmed.toUpperCase())}`;
  }
  const escaped = trimmed.replace(/["\\]/g, '\\$&');
  return `${cleanBase}/issues/?jql=${encodeURIComponent(`text ~ "${escaped}" ORDER BY updated DESC`)}`;
}

export function registerOmniboxHandlers(): void {
  if (typeof chrome === 'undefined' || !chrome.omnibox) {
    return;
  }

  chrome.omnibox.onInputChanged.addListener((text, suggest) => {
    void (async () => {
      try {
        const [sync, local] = await Promise.all([getSyncConfig(), getLocalState()]);
        const trimmed = text.trim();

        if (!sync.site) {
          chrome.omnibox.setDefaultSuggestion({
            description: 'Connect your Jira Cloud site in Q Brief Settings',
          });
          suggest([]);
          return;
        }

        if (!trimmed) {
          chrome.omnibox.setDefaultSuggestion({
            description: 'Q Brief: Type an issue key (e.g. PROJ-123) or search cached tickets',
          });
        } else if (ISSUE_KEY_EXACT_RE.test(trimmed)) {
          chrome.omnibox.setDefaultSuggestion({
            description: `Open <match>${escapeOmniboxXml(trimmed.toUpperCase())}</match> in Jira Cloud`,
          });
        } else {
          chrome.omnibox.setDefaultSuggestion({
            description: `Search Jira Cloud for <match>${escapeOmniboxXml(trimmed)}</match>`,
          });
        }

        const suggestions = buildOmniboxSuggestions(trimmed, sync, local);
        suggest(suggestions);
      } catch (err) {
        console.error('[Q Brief] Omnibox suggestion failed:', err);
      }
    })();
  });

  chrome.omnibox.onInputEntered.addListener((text, disposition) => {
    void (async () => {
      try {
        const sync = await getSyncConfig();
        const url = resolveOmniboxDestination(text, sync.site?.baseUrl);
        if (!url) {
          await chrome.runtime.openOptionsPage();
          return;
        }
        await openOrFocusUrl(url, disposition as OpenDisposition);
      } catch (err) {
        console.error('[Q Brief] Omnibox navigation failed:', err);
      }
    })();
  });
}
