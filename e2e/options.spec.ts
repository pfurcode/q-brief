import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from './fixtures';

test.describe('Options Page & Settings', () => {
  test.beforeEach(async ({ resetExtension, connectDemoSite }) => {
    await resetExtension();
    await connectDemoSite();
  });

  test('navigates between sidebar spokes and updates URL hash', async ({ openOptions }) => {
    const options = await openOptions('#connection');

    await expect(options.getByText('demo.atlassian.net').first()).toBeVisible();

    const nav = options.getByRole('navigation', { name: 'Settings sections' });
    await nav.getByRole('link', { name: /Jira spaces/i }).click();
    await expect(options).toHaveURL(/#spaces$/);
    await expect(options.getByRole('heading', { name: 'Jira spaces' })).toBeVisible();

    await nav.getByRole('link', { name: /Display/i }).click();
    await expect(options).toHaveURL(/#display$/);
    await expect(options.getByRole('heading', { name: 'Display' })).toBeVisible();

    await nav.getByRole('link', { name: /Custom fields/i }).click();
    await expect(options).toHaveURL(/#custom-fields$/);

    await nav.getByRole('link', { name: /Preferences/i }).click();
    await expect(options).toHaveURL(/#preferences$/);
    await expect(options.getByText('Poll interval')).toBeVisible();

    await nav.getByRole('link', { name: /Help & Guide/i }).click();
    await expect(options).toHaveURL(/#help$/);
  });

  test('discovers Jira spaces and filters popup issues when a space is disabled', async ({
    openOptions,
    openPopup,
  }) => {
    const options = await openOptions('#spaces');

    await options.getByRole('button', { name: 'Discover' }).click();
    await expect(options.getByText('Synced 2 spaces.')).toBeVisible();
    await expect(options.getByText('IT Support')).toBeVisible();
    await expect(options.getByText('Engineering')).toBeVisible();

    // Disable Engineering (ENG) space
    await options.getByRole('switch', { name: 'Disable Engineering (ENG)' }).click();
    await expect(options.getByText('1 of 2').first()).toBeVisible();

    // Open popup and verify ENG-202 is filtered out
    const popup = await openPopup();
    await expect(popup.locator('[data-issue-key="SUP-101"]')).toBeVisible();
    await expect(popup.locator('[data-issue-key="ENG-202"]')).toHaveCount(0);
  });

  test('persists theme and display options across reload', async ({ openOptions }) => {
    const options = await openOptions('#preferences');

    await options.getByRole('radio', { name: 'Dark' }).click();
    await expect(options.locator('html')).toHaveAttribute('data-color-mode', 'dark');

    await options.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: /Display/i }).click();
    const labelsCheckbox = options.locator('label', { hasText: 'Labels' }).locator('input[type="checkbox"]');
    await labelsCheckbox.click();
    await expect(labelsCheckbox).not.toBeChecked();

    await options.reload();
    await expect(options.locator('html')).toHaveAttribute('data-color-mode', 'dark');
    await expect(
      options.locator('label', { hasText: 'Labels' }).locator('input[type="checkbox"]'),
    ).not.toBeChecked();
  });

  test('persists Issues per page in Display settings across reload', async ({ openOptions }) => {
    const options = await openOptions('#display');

    const pageSizeSelect = options.locator('#qbrief-page-size-select');
    await expect(pageSizeSelect).toBeVisible();
    await expect(pageSizeSelect).toHaveValue('25');

    await pageSizeSelect.selectOption('10');
    await expect(pageSizeSelect).toHaveValue('10');

    await options.reload();
    await expect(options.locator('#qbrief-page-size-select')).toHaveValue('10');
  });

  test('exports and imports settings JSON', async ({ openOptions }) => {
    const options = await openOptions('#preferences');

    const [download] = await Promise.all([
      options.waitForEvent('download'),
      options.getByRole('button', { name: 'Export' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('q-brief-settings.json');
    await expect(options.getByText(/Settings exported/i)).toBeVisible();

    // Write an import JSON payload to a temp file and import it
    const tmpFile = path.join(os.tmpdir(), `q-brief-import-${Date.now()}.json`);
    fs.writeFileSync(
      tmpFile,
      JSON.stringify({
        schemaVersion: 1,
        site: {
          id: 'demo',
          baseUrl: 'https://demo.atlassian.net',
          authMode: 'session',
        },
        queues: [
          {
            id: 'demo-imported-q',
            siteId: 'demo',
            kind: 'jql',
            name: 'Imported Queue',
            enabled: true,
            includeInBadge: true,
            notify: false,
            jql: 'updated >= -14d ORDER BY updated DESC',
          },
        ],
        spaces: [],
        customFields: [],
        polling: { intervalMinutes: 5 },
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
          theme: 'light',
          badgeMode: 'unread',
          locale: 'auto',
          defaultQueueId: 'demo-imported-q',
        },
      }),
    );

    try {
      const fileInput = options.locator('input[type="file"][aria-label="Import Q Brief settings JSON"]');
      await fileInput.setInputFiles(tmpFile);
      await expect(options.getByText(/Imported 1 queue\(s\)/i)).toBeVisible();
      await expect(options.getByText('Every 5 mins')).toBeVisible();
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  });

  test('switches language in Preferences and persists across reload', async ({ openOptions }) => {
    const options = await openOptions('#preferences');

    const localeSelect = options.locator('#qbrief-locale-select');
    await expect(localeSelect).toBeVisible();
    await localeSelect.selectOption('it');

    await expect(options.getByRole('heading', { name: 'Impostazioni Q Brief' })).toBeVisible();
    await expect(options.getByText('Intervallo di aggiornamento')).toBeVisible();

    await options.reload();
    await expect(options.locator('#qbrief-locale-select')).toHaveValue('it');
    await expect(options.getByRole('heading', { name: 'Impostazioni Q Brief' })).toBeVisible();
    await expect(options.getByText('Intervallo di aggiornamento')).toBeVisible();
  });
});
