/**
 * Q Brief Manifest V3 Background Service Worker.
 * Stateless by design: all persistent state is stored in chrome.storage
 * and periodic polling is driven by chrome.alarms.
 */

import { onRuntimeMessage } from '../core/messaging/bus.ts';
import type { RuntimeMessage, RuntimeResponse } from '../core/messaging/protocol.ts';
import {
  extractChangedPollIntervals,
  getLocalState,
  getSyncConfig,
  isSyncStorageChange,
  updateLocalState,
} from '../core/storage/repo.ts';
import { normalizeSiteUrl } from '../core/storage/schema.ts';
import { applyBadge } from './badge.ts';
import { registerContextMenuClickHandler, registerContextMenus } from './context-menus.ts';
import { handleDiscoveryMessage } from './handlers/discovery.ts';
import { handleIssuesReadMessage } from './handlers/issues.ts';
import { handleMutationMessage } from './handlers/mutations.ts';
import { registerOmniboxHandlers } from './omnibox.ts';
import {
  BACKOFF_ALARM_NAME,
  POLL_ALARM_NAME,
  recoverStaleSyncingState,
  runPollCycle,
  syncPollAlarm,
} from './poller.ts';
import { openOrFocusIssueTab, openOrFocusUrl } from './tabs.ts';

async function initializeWorker(): Promise<void> {
  await recoverStaleSyncingState();
  const [sync, local] = await Promise.all([getSyncConfig(), getLocalState()]);
  await Promise.all([
    syncPollAlarm(sync.polling.intervalMinutes),
    applyBadge(sync, local),
    registerContextMenus(sync, local),
  ]);
}

chrome.runtime.onInstalled.addListener((details) => {
  void (async () => {
    try {
      await initializeWorker();
      console.info(`[Q Brief] Service worker initialized (${details.reason}).`);
    } catch (err) {
      console.error('[Q Brief] onInstalled failed:', err);
    }
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    try {
      await initializeWorker();
    } catch (err) {
      console.error('[Q Brief] onStartup failed:', err);
    }
  })();
});

const ISSUE_NOTIFICATION_PREFIX = 'qbrief:issue:';
const BATCH_NOTIFICATION_PREFIX = 'qbrief:batch:';

let notificationListenersAttached = false;

async function openNotificationTarget(notificationId: string): Promise<void> {
  const isIssueNotification = notificationId.startsWith(ISSUE_NOTIFICATION_PREFIX);
  const isBatchNotification = notificationId.startsWith(BATCH_NOTIFICATION_PREFIX);
  if (!isIssueNotification && !isBatchNotification) {
    return;
  }

  const sync = await getSyncConfig();
  const baseUrl = sync.site?.baseUrl.replace(/\/+$/, '');
  if (!baseUrl) {
    return;
  }

  if (isIssueNotification) {
    const issueKey = notificationId.slice(ISSUE_NOTIFICATION_PREFIX.length);
    if (issueKey) {
      await openOrFocusIssueTab(baseUrl, issueKey);
    }
  } else {
    await openOrFocusUrl(baseUrl);
  }
}

function ensureNotificationListeners(): void {
  if (notificationListenersAttached || !chrome.notifications?.onClicked) {
    return;
  }
  notificationListenersAttached = true;

  chrome.notifications.onClicked.addListener((notificationId) => {
    void (async () => {
      try {
        await openNotificationTarget(notificationId);
        await chrome.notifications.clear(notificationId);
      } catch (err) {
        console.error('[Q Brief] Notification click handler failed:', err);
      }
    })();
  });

  if (chrome.notifications.onButtonClicked) {
    chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
      const isIssueNotification = notificationId.startsWith(ISSUE_NOTIFICATION_PREFIX);
      const isBatchNotification = notificationId.startsWith(BATCH_NOTIFICATION_PREFIX);
      if (!isIssueNotification && !isBatchNotification) {
        return;
      }

      void (async () => {
        try {
          if (buttonIndex === 0) {
            await openNotificationTarget(notificationId);
          } else if (buttonIndex === 1) {
            const issueKey = isIssueNotification
              ? notificationId.slice(ISSUE_NOTIFICATION_PREFIX.length)
              : null;
            const [sync, updatedLocal] = await Promise.all([
              getSyncConfig(),
              updateLocalState((prev) => ({
                ...prev,
                unreadKeys: issueKey ? prev.unreadKeys.filter((k) => k !== issueKey) : [],
              })),
            ]);
            await applyBadge(sync, updatedLocal);
          }
          await chrome.notifications.clear(notificationId);
        } catch (err) {
          console.error('[Q Brief] Notification button handler failed:', err);
        }
      })();
    });
  }
}

ensureNotificationListeners();

if (chrome.permissions?.onAdded) {
  chrome.permissions.onAdded.addListener((added) => {
    if (added.permissions?.includes('notifications')) {
      ensureNotificationListeners();
    }
  });
}

// Auto-recover from auth_required once the user signs back into their Jira Cloud site
if (chrome.tabs?.onUpdated) {
  chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
    if (
      changeInfo.status !== 'complete' ||
      !tab.url?.startsWith('https://') ||
      !tab.url.includes('.atlassian.net')
    ) {
      return;
    }
    void (async () => {
      try {
        const tabOrigin = normalizeSiteUrl(tab.url!);
        const [sync, local] = await Promise.all([getSyncConfig(), getLocalState()]);
        if (
          local.syncState.status !== 'auth_required' ||
          !sync.site ||
          sync.site.authMode !== 'session'
        ) {
          return;
        }
        const siteOrigin = normalizeSiteUrl(sync.site.baseUrl);
        if (tabOrigin !== siteOrigin) {
          return;
        }
        await runPollCycle({ manual: true });
      } catch {
        // Ignore non-Atlassian URLs or transient errors during auto-recovery probe
      }
    })();
  });
}

registerOmniboxHandlers();
registerContextMenuClickHandler(() => runPollCycle({ manual: true }));

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== POLL_ALARM_NAME && alarm.name !== BACKOFF_ALARM_NAME) {
    return;
  }
  void (async () => {
    try {
      await runPollCycle({ manual: false });
    } catch (err) {
      console.error('[Q Brief] Poll cycle failed:', err);
    }
  })();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'sync' || !isSyncStorageChange(changes)) {
    return;
  }
  const { prevInterval, nextInterval } = extractChangedPollIntervals(changes);
  void (async () => {
    try {
      const [sync, local] = await Promise.all([getSyncConfig(), getLocalState()]);
      if (prevInterval !== nextInterval) {
        await syncPollAlarm(sync.polling.intervalMinutes);
      }
      await Promise.all([applyBadge(sync, local), registerContextMenus(sync, local)]);
    } catch (err) {
      console.error('[Q Brief] Sync storage change handler failed:', err);
    }
  })();
});

async function handleMessage(message: RuntimeMessage): Promise<RuntimeResponse<unknown>> {
  switch (message.type) {
    case 'POLL_NOW': {
      const syncState = await runPollCycle({
        manual: true,
        queueId: message.queueId,
      });
      return { ok: true, data: syncState };
    }

    case 'TEST_CONNECTION':
    case 'DISCOVER_JSM_QUEUES':
    case 'DISCOVER_FAVOURITE_FILTERS':
    case 'DISCOVER_SPACES':
    case 'GET_SITE_BRANDING':
    case 'DISCOVER_CUSTOM_FIELDS':
    case 'DISCOVER_ISSUE_CUSTOM_FIELDS':
    case 'SYNC_ASSETS_FIELDS':
      return handleDiscoveryMessage(message);

    case 'FETCH_ISSUE_DETAIL':
    case 'FETCH_ATTACHMENT_PREVIEW':
    case 'FETCH_ISSUE_ACTIVITY':
    case 'SEARCH_USERS':
    case 'SEARCH_ASSIGNABLE_USERS':
    case 'GET_PRIORITIES':
    case 'LOAD_MORE_QUEUE':
    case 'GET_TRANSITIONS':
    case 'GET_EDIT_FIELDS':
      return handleIssuesReadMessage(message);

    case 'UPDATE_CUSTOM_FIELD':
    case 'POST_COMMENT':
    case 'UPDATE_COMMENT':
    case 'DELETE_COMMENT':
    case 'ADD_WORKLOG':
    case 'UPDATE_WORKLOG':
    case 'DELETE_WORKLOG':
    case 'ANSWER_APPROVAL':
    case 'UPDATE_ISSUE_FIELDS':
    case 'TRANSITION_ISSUE':
    case 'ASSIGN_ISSUE':
    case 'TOGGLE_WATCH':
    case 'ADD_JSM_PARTICIPANT':
    case 'REMOVE_JSM_PARTICIPANT':
    case 'UPLOAD_ATTACHMENT':
      return handleMutationMessage(message);

    case 'MARK_READ': {
      const toRemove = new Set(message.issueKeys);
      const [sync, updatedLocal] = await Promise.all([
        getSyncConfig(),
        updateLocalState((prev) => ({
          ...prev,
          unreadKeys: prev.unreadKeys.filter((key) => !toRemove.has(key)),
        })),
      ]);
      await applyBadge(sync, updatedLocal);
      return { ok: true, data: updatedLocal.unreadKeys };
    }

    case 'MARK_ALL_READ': {
      const [sync, updatedLocal] = await Promise.all([
        getSyncConfig(),
        updateLocalState((prev) => {
          if (!message.queueId) {
            return { ...prev, unreadKeys: [] };
          }
          const snapshot = prev.snapshots[message.queueId];
          if (!snapshot) {
            return prev;
          }
          const queueKeys = new Set(snapshot.issues.map((issue) => issue.key));
          return {
            ...prev,
            unreadKeys: prev.unreadKeys.filter((key) => !queueKeys.has(key)),
          };
        }),
      ]);
      await applyBadge(sync, updatedLocal);
      return { ok: true, data: updatedLocal.unreadKeys };
    }

    case 'SYNC_ALARM': {
      const sync = await getSyncConfig();
      await syncPollAlarm(sync.polling.intervalMinutes);
      return { ok: true, data: null };
    }

    case 'CLEAR_AUTH_ERROR': {
      const [sync, updatedLocal] = await Promise.all([
        getSyncConfig(),
        updateLocalState((prev) => {
          if (prev.syncState.status !== 'auth_required') {
            return prev;
          }
          return {
            ...prev,
            syncState: {
              status: 'idle',
              lastSyncAt: prev.syncState.lastSyncAt,
              backoffUntil: null,
              consecutiveErrors: 0,
            },
          };
        }),
      ]);
      await applyBadge(sync, updatedLocal);
      return { ok: true, data: updatedLocal.syncState };
    }

    default:
      return {
        ok: false,
        error: {
          code: 'UNKNOWN',
          message: 'Not implemented yet',
        },
      };
  }
}

onRuntimeMessage((message) => handleMessage(message));
