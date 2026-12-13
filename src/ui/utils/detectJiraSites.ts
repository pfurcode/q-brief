import { normalizeSiteUrl } from '../../core/storage/schema.ts';

/**
 * Auto-discovers Jira Cloud sites (*.atlassian.net) from currently open Chrome tabs.
 * Works with the existing `host_permissions: ["https://*.atlassian.net/*"]` —
 * no extra `tabs` permission required.
 */
export async function detectOpenJiraSites(): Promise<string[]> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
    return [];
  }

  try {
    const tabs = await chrome.tabs.query({ url: 'https://*.atlassian.net/*' });
    const seen = new Set<string>();
    const activeFirst: string[] = [];
    const others: string[] = [];

    for (const tab of tabs) {
      if (!tab.url) continue;
      try {
        const origin = normalizeSiteUrl(tab.url);
        if (seen.has(origin)) continue;
        seen.add(origin);
        if (tab.active) {
          activeFirst.push(origin);
        } else {
          others.push(origin);
        }
      } catch {
        // Ignore non-standard or invalid Atlassian URLs
      }
    }

    return [...activeFirst, ...others];
  } catch {
    return [];
  }
}
