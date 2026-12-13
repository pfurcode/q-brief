import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chromium,
  test as base,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import { MockJiraServer } from './mock-jira-server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const DEMO_ORIGIN = 'https://demo.atlassian.net';

export interface ConnectDemoOptions {
  queues?: Array<{
    id: string;
    siteId: string;
    kind: 'jql' | 'jsm_queue';
    name: string;
    enabled: boolean;
    includeInBadge: boolean;
    notify: boolean;
    jql?: string;
    serviceDeskId?: string;
    jsmQueueId?: string;
  }>;
  spaces?: Array<{
    id: string;
    key: string;
    name: string;
    projectTypeKey?: string;
    enabled: boolean;
  }>;
  unreadKeys?: string[];
}

interface WorkerFixtures {
  mockServer: MockJiraServer;
  extensionContext: BrowserContext;
  extensionId: string;
}

interface TestFixtures {
  ensureWorkerPatched: () => Promise<Worker>;
  resetExtension: () => Promise<void>;
  openPopup: () => Promise<Page>;
  openOptions: (hash?: string) => Promise<Page>;
  connectDemoSite: (options?: ConnectDemoOptions) => Promise<void>;
}

async function installServiceWorkerFetchInterceptor(
  worker: Worker,
  mockOrigin: string,
): Promise<void> {
  await worker.evaluate(
    ({ demoOrigin, targetOrigin }) => {
      const g = globalThis as unknown as {
        __qbriefFetchPatched?: boolean;
        __qbriefTargetOrigin?: string;
      };
      g.__qbriefTargetOrigin = targetOrigin;
      if (g.__qbriefFetchPatched) return;
      g.__qbriefFetchPatched = true;

      const originalFetch = globalThis.fetch.bind(globalThis);
      globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const currentTarget = g.__qbriefTargetOrigin ?? targetOrigin;
        if (typeof input === 'string') {
          if (input.startsWith(demoOrigin)) {
            return originalFetch(currentTarget + input.slice(demoOrigin.length), init);
          }
          return originalFetch(input, init);
        }
        if (input instanceof URL) {
          const href = input.toString();
          if (href.startsWith(demoOrigin)) {
            return originalFetch(currentTarget + href.slice(demoOrigin.length), init);
          }
          return originalFetch(input, init);
        }
        if (input instanceof Request && input.url.startsWith(demoOrigin)) {
          const rewritten = new Request(
            currentTarget + input.url.slice(demoOrigin.length),
            input,
          );
          return originalFetch(rewritten, init);
        }
        return originalFetch(input, init);
      };
    },
    { demoOrigin: DEMO_ORIGIN, targetOrigin: mockOrigin },
  );
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  mockServer: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const server = new MockJiraServer();
      await server.start();
      await use(server);
      await server.stop();
    },
    { scope: 'worker' },
  ],

  extensionContext: [
    async ({ mockServer }, use) => {
      if (!fs.existsSync(path.join(DIST_DIR, 'manifest.json'))) {
        throw new Error(
          `Extension build not found at ${DIST_DIR}. Run "npm run build" or "npm run test:e2e".`,
        );
      }

      const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qbrief-e2e-'));
      const context = await chromium.launchPersistentContext(userDataDir, {
        channel: 'chromium',
        headless: process.env.HEADED !== '1',
        args: [
          `--disable-extensions-except=${DIST_DIR}`,
          `--load-extension=${DIST_DIR}`,
          '--no-first-run',
          '--no-default-browser-check',
        ],
      });

      await context.route(`${DEMO_ORIGIN}/**`, async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const targetUrl = `${mockServer.origin}${url.pathname}${url.search}`;
        const response = await context.request.fetch(targetUrl, {
          method: req.method(),
          headers: req.headers(),
          data: req.postDataBuffer() ?? undefined,
        });
        await route.fulfill({ response });
      });

      let [sw] = context.serviceWorkers();
      if (!sw) {
        sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
      }
      await installServiceWorkerFetchInterceptor(sw, mockServer.origin);

      context.on('serviceworker', (newWorker) => {
        void installServiceWorkerFetchInterceptor(newWorker, mockServer.origin);
      });

      await use(context);

      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    },
    { scope: 'worker' },
  ],

  extensionId: [
    async ({ extensionContext }, use) => {
      let [sw] = extensionContext.serviceWorkers();
      if (!sw) {
        sw = await extensionContext.waitForEvent('serviceworker', { timeout: 15_000 });
      }
      const extId = new URL(sw.url()).host;
      await use(extId);
    },
    { scope: 'worker' },
  ],

  ensureWorkerPatched: async ({ extensionContext, mockServer }, use) => {
    const fn = async (): Promise<Worker> => {
      let [sw] = extensionContext.serviceWorkers();
      if (!sw) {
        sw = await extensionContext.waitForEvent('serviceworker', { timeout: 15_000 });
      }
      await installServiceWorkerFetchInterceptor(sw, mockServer.origin);
      return sw;
    };
    await use(fn);
  },

  resetExtension: async ({ extensionContext, extensionId, mockServer, ensureWorkerPatched }, use) => {
    const fn = async (): Promise<void> => {
      mockServer.reset();
      const sw = await ensureWorkerPatched();
      await sw.evaluate(async () => {
        await chrome.storage.sync.clear();
        await chrome.storage.local.clear();
      });
      const tmp = await extensionContext.newPage();
      await tmp.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
      await tmp.evaluate(() => {
        window.localStorage.clear();
      });
      await tmp.close();
    };
    await use(fn);
  },

  openPopup: async ({ extensionContext, extensionId, ensureWorkerPatched }, use) => {
    const pages: Page[] = [];
    const fn = async (): Promise<Page> => {
      await ensureWorkerPatched();
      const page = await extensionContext.newPage();
      pages.push(page);
      await page.setViewportSize({ width: 800, height: 600 });
      await page.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
      await page.waitForLoadState('domcontentloaded');
      return page;
    };
    await use(fn);
    for (const p of pages) {
      if (!p.isClosed()) {
        await p.close();
      }
    }
  },

  openOptions: async ({ extensionContext, extensionId, ensureWorkerPatched }, use) => {
    const pages: Page[] = [];
    const fn = async (hash = ''): Promise<Page> => {
      await ensureWorkerPatched();
      const page = await extensionContext.newPage();
      pages.push(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`chrome-extension://${extensionId}/src/options/index.html${hash}`);
      await page.waitForLoadState('domcontentloaded');
      return page;
    };
    await use(fn);
    for (const p of pages) {
      if (!p.isClosed()) {
        await p.close();
      }
    }
  },

  connectDemoSite: async ({ extensionContext, extensionId, ensureWorkerPatched }, use) => {
    const fn = async (options?: ConnectDemoOptions): Promise<void> => {
      const sw = await ensureWorkerPatched();
      const defaultQueues = options?.queues ?? [
        {
          id: 'demo-my-open-issues',
          siteId: 'demo',
          kind: 'jql' as const,
          name: 'My Open Issues',
          enabled: true,
          includeInBadge: true,
          notify: true,
          jql: 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC',
        },
        {
          id: 'demo-recently-updated',
          siteId: 'demo',
          kind: 'jql' as const,
          name: 'Recently Updated',
          enabled: true,
          includeInBadge: true,
          notify: false,
          jql: 'updated >= -7d AND statusCategory != Done ORDER BY updated DESC',
        },
      ];

      await sw.evaluate(
        async ({ queues, spaces }) => {
          const syncPayload = {
            schemaVersion: 1,
            site: {
              id: 'demo',
              baseUrl: 'https://demo.atlassian.net',
              authMode: 'session',
            },
            queues,
            spaces: spaces ?? [],
            customFields: [],
            polling: { intervalMinutes: 3 },
            workHours: {
              enabled: false,
              days: [1, 2, 3, 4, 5],
              startTime: '09:00',
              endTime: '18:00',
              offHoursBadge: 'hide',
            },
            notifications: {
              enabled: false,
              onNewIssue: true,
              onStatusChanged: true,
              onReassignedToMe: true,
              batchThreshold: 3,
            },
            ui: {
              theme: 'auto',
              badgeMode: 'total',
              locale: 'auto',
              defaultQueueId: queues[0]?.id ?? null,
              display: {
                showLabels: true,
                showReporter: true,
                showAssignee: true,
                showPriority: true,
                showDates: true,
                showSlas: true,
                showRelatedIssues: true,
                showAttachments: true,
                listShowStatus: true,
                listShowAssignee: true,
                listShowPriority: true,
                listShowUpdated: true,
              },
            },
          };
          await chrome.storage.sync.set({ jiraq_sync_v1: syncPayload });
        },
        { queues: defaultQueues, spaces: options?.spaces },
      );

      // Trigger TEST_CONNECTION (populates currentUser & jsmAvailable) then POLL_NOW
      const helper = await extensionContext.newPage();
      await helper.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
      const connResult = await helper.evaluate(async () => {
        return await chrome.runtime.sendMessage({
          type: 'TEST_CONNECTION',
          site: {
            id: 'demo',
            baseUrl: 'https://demo.atlassian.net',
            authMode: 'session',
          },
        });
      });
      if (connResult && typeof connResult === 'object' && 'ok' in connResult && !connResult.ok) {
        await helper.close();
        throw new Error(`TEST_CONNECTION failed: ${JSON.stringify(connResult)}`);
      }
      const pollResult = await helper.evaluate(async () => {
        return await chrome.runtime.sendMessage({ type: 'POLL_NOW' });
      });
      await helper.close();

      if (pollResult && typeof pollResult === 'object' && 'ok' in pollResult && !pollResult.ok) {
        throw new Error(`POLL_NOW failed: ${JSON.stringify(pollResult)}`);
      }

      if (options?.unreadKeys && options.unreadKeys.length > 0) {
        const unreadKeys = options.unreadKeys;
        await sw.evaluate(async (keys) => {
          const data = await chrome.storage.local.get('jiraq_local_v1');
          const local = (data.jiraq_local_v1 ?? {}) as Record<string, unknown>;
          await chrome.storage.local.set({
            jiraq_local_v1: {
              ...local,
              unreadKeys: keys,
            },
          });
        }, unreadKeys);
      }
    };
    await use(fn);
  },
});

export { expect } from '@playwright/test';
