import { getLocalState, getSyncConfig } from '../core/storage/repo.ts';
import {
  filterIssuesByEnabledSpaces,
  type LocalStorageSchema,
  type QueueConfig,
  type QueueSnapshot,
  type SyncStorageSchema,
} from '../core/storage/schema.ts';
import { openOrFocusIssueTab, openOrFocusUrl } from './tabs.ts';

export const MENU_ACTION_REFRESH = 'qbrief-action-refresh';
export const MENU_QUEUE_PREFIX = 'qbrief-action-queue:';
export const MENU_SELECTION_OPEN_JIRA = 'qbrief-selection-open-jira';
export const MAX_ACTION_QUEUE_ITEMS = 5;

const JIRA_KEY_IN_TEXT_RE = /\b([A-Z][A-Z0-9_]*-\d+)\b/i;

let menuRebuildChain: Promise<void> = Promise.resolve();

export function extractJiraKeyFromSelection(text: string | undefined): string | null {
  if (!text) return null;
  const match = JIRA_KEY_IN_TEXT_RE.exec(text.trim());
  return match?.[1] ? match[1].toUpperCase() : null;
}

export function buildQueueJiraUrl(
  siteBaseUrl: string,
  queue: QueueConfig,
  snapshot?: QueueSnapshot,
): string {
  const cleanBase = siteBaseUrl.replace(/\/+$/, '');
  if (queue.kind === 'jql' && queue.jql?.trim()) {
    return `${cleanBase}/issues/?jql=${encodeURIComponent(queue.jql.trim())}`;
  }
  if (queue.kind === 'jsm_queue' && queue.jsmQueueId?.trim()) {
    const projectKey = snapshot?.issues.find((i) => i.projectKey)?.projectKey;
    if (projectKey) {
      return `${cleanBase}/jira/servicedesk/projects/${encodeURIComponent(projectKey)}/queues/custom/${encodeURIComponent(queue.jsmQueueId.trim())}`;
    }
  }
  return cleanBase;
}

export function buildActionMenuItems(
  sync: SyncStorageSchema,
  local: LocalStorageSchema,
): chrome.contextMenus.CreateProperties[] {
  const items: chrome.contextMenus.CreateProperties[] = [
    {
      id: MENU_ACTION_REFRESH,
      title: 'Refresh queues now',
      contexts: ['action'],
    },
  ];

  if (sync.site) {
    const hasDisabledSpaces = sync.spaces.some((space) => !space.enabled);
    const enabledQueues = sync.queues
      .filter((queue) => queue.enabled)
      .slice(0, MAX_ACTION_QUEUE_ITEMS);

    for (const queue of enabledQueues) {
      const snapshot = local.snapshots[queue.id];
      let title = queue.name;
      if (snapshot) {
        const count = hasDisabledSpaces
          ? filterIssuesByEnabledSpaces(snapshot.issues, sync.spaces).length
          : Math.max(0, snapshot.totalCount);
        title = `${queue.name} (${count})`;
      }
      items.push({
        id: `${MENU_QUEUE_PREFIX}${queue.id}`,
        title,
        contexts: ['action'],
      });
    }
  }

  return items;
}

export function registerContextMenus(
  syncOverride?: SyncStorageSchema,
  localOverride?: LocalStorageSchema,
): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.contextMenus) {
    return Promise.resolve();
  }

  const run = async (): Promise<void> => {
    try {
      const [sync, local] =
        syncOverride && localOverride
          ? [syncOverride, localOverride]
          : await Promise.all([
              syncOverride ? Promise.resolve(syncOverride) : getSyncConfig(),
              localOverride ? Promise.resolve(localOverride) : getLocalState(),
            ]);

      await new Promise<void>((resolve) => {
        chrome.contextMenus.removeAll(() => resolve());
      });

      const items: chrome.contextMenus.CreateProperties[] = [
        ...buildActionMenuItems(sync, local),
        {
          id: MENU_SELECTION_OPEN_JIRA,
          title: 'Open "%s" in Jira (Q Brief)',
          contexts: ['selection'],
        },
      ];

      for (const item of items) {
        chrome.contextMenus.create(item, () => {
          void chrome.runtime?.lastError;
        });
      }
    } catch (err) {
      console.error('[Q Brief] Failed to register context menus:', err);
    }
  };

  menuRebuildChain = menuRebuildChain.then(run, run);
  return menuRebuildChain;
}

export function registerContextMenuClickHandler(
  onRefresh: () => Promise<unknown>,
): void {
  if (typeof chrome === 'undefined' || !chrome.contextMenus?.onClicked) {
    return;
  }

  chrome.contextMenus.onClicked.addListener((info) => {
    void (async () => {
      try {
        const menuId = String(info.menuItemId);

        if (menuId === MENU_ACTION_REFRESH) {
          if (chrome.action?.setBadgeText) {
            await chrome.action.setBadgeText({ text: '…' });
          }
          await onRefresh();
          return;
        }

        if (menuId.startsWith(MENU_QUEUE_PREFIX)) {
          const queueId = menuId.slice(MENU_QUEUE_PREFIX.length);
          const [sync, local] = await Promise.all([getSyncConfig(), getLocalState()]);
          const baseUrl = sync.site?.baseUrl;
          if (!baseUrl) {
            await chrome.runtime.openOptionsPage();
            return;
          }
          const queue = sync.queues.find((q) => q.id === queueId);
          if (!queue) {
            await openOrFocusUrl(baseUrl.replace(/\/+$/, ''));
            return;
          }
          const url = buildQueueJiraUrl(baseUrl, queue, local.snapshots[queue.id]);
          await openOrFocusUrl(url);
          return;
        }

        if (menuId === MENU_SELECTION_OPEN_JIRA) {
          const sync = await getSyncConfig();
          const baseUrl = sync.site?.baseUrl.replace(/\/+$/, '');
          if (!baseUrl) {
            await chrome.runtime.openOptionsPage();
            return;
          }
          const issueKey = extractJiraKeyFromSelection(info.selectionText);
          if (issueKey) {
            await openOrFocusIssueTab(baseUrl, issueKey);
          } else {
            const query = (info.selectionText ?? '').trim().slice(0, 120);
            if (!query) {
              await openOrFocusUrl(baseUrl);
              return;
            }
            const escaped = query.replace(/["\\]/g, '\\$&');
            const searchUrl = `${baseUrl}/issues/?jql=${encodeURIComponent(`text ~ "${escaped}" ORDER BY updated DESC`)}`;
            await openOrFocusUrl(searchUrl);
          }
        }
      } catch (err) {
        console.error('[Q Brief] Context menu action failed:', err);
      }
    })();
  });
}
