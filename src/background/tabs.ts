import { normalizeSiteUrl } from '../core/storage/schema.ts';

export type OpenDisposition = 'currentTab' | 'newForegroundTab' | 'newBackgroundTab';

function assertSafeAtlassianUrl(url: string): string {
  const parsed = new URL(url);
  normalizeSiteUrl(parsed.origin);
  return parsed.toString();
}

/**
 * Opens a Jira URL, focusing an existing tab when possible on foreground opens
 * so repeated clicks on notifications, omnibox results, or context menus don't
 * spawn duplicate tabs.
 */
export async function openOrFocusUrl(
  url: string,
  disposition: OpenDisposition = 'newForegroundTab',
): Promise<void> {
  const safeUrl = assertSafeAtlassianUrl(url);
  if (disposition === 'newBackgroundTab') {
    await chrome.tabs.create({ url: safeUrl, active: false });
    return;
  }

  if (disposition === 'currentTab') {
    await chrome.tabs.update({ url: safeUrl });
    return;
  }

  const baseMatch = safeUrl.split(/[?#]/)[0];
  try {
    const existingTabs = await chrome.tabs.query({ url: `${baseMatch}*` });
    const match = existingTabs.find((t) => typeof t.id === 'number');
    if (match?.id !== undefined) {
      await chrome.tabs.update(match.id, { active: true });
      if (typeof match.windowId === 'number' && chrome.windows?.update) {
        await chrome.windows.update(match.windowId, { focused: true }).catch(() => undefined);
      }
      return;
    }
  } catch {
    // Fallback to opening a new tab if tab query fails
  }

  await chrome.tabs.create({ url: safeUrl });
}

export async function openOrFocusIssueTab(
  baseUrl: string,
  issueKey: string,
  disposition: OpenDisposition = 'newForegroundTab',
): Promise<void> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const url = `${cleanBase}/browse/${encodeURIComponent(issueKey.trim().toUpperCase())}`;
  await openOrFocusUrl(url, disposition);
}
