import { expect, test } from './fixtures';

test.describe('Onboarding & Connection', () => {
  test.beforeEach(async ({ resetExtension }) => {
    await resetExtension();
  });

  test('connects from unconfigured popup via Quick Connect and loads starter queues', async ({
    openPopup,
    mockServer,
  }) => {
    const popup = await openPopup();

    await expect(popup.getByRole('heading', { name: 'Welcome to Q Brief' })).toBeVisible();

    const siteInput = popup.locator('#quick-connect-site');
    await siteInput.fill('demo');
    await expect(popup.locator('code', { hasText: 'https://demo.atlassian.net' })).toBeVisible();

    await popup.getByRole('button', { name: 'Connect with Browser Session' }).click();

    // Transitions from Quick Connect card to the 2-column triage workspace
    await expect(popup.getByRole('combobox', { name: 'Select queue' })).toBeVisible();
    await expect(popup.locator('[data-issue-key="SUP-101"]')).toBeVisible();
    await expect(popup.locator('[data-issue-key="ENG-202"]')).toBeVisible();

    // Auto-selects the first issue and loads its detail pane
    await expect(
      popup.getByRole('heading', { name: 'VPN authentication failing on macOS' }),
    ).toBeVisible();

    expect(
      mockServer.requests.some((r) => r.method === 'GET' && r.pathname === '/rest/api/3/myself'),
    ).toBe(true);
    expect(
      mockServer.requests.some(
        (r) => r.method === 'POST' && r.pathname === '/rest/api/3/search/jql',
      ),
    ).toBe(true);
  });

  test('shows session expired guidance when Jira returns 401 on Quick Connect', async ({
    openPopup,
    mockServer,
  }) => {
    mockServer.setAuthError(true);
    const popup = await openPopup();

    await popup.locator('#quick-connect-site').fill('demo');
    await popup.getByRole('button', { name: 'Connect with Browser Session' }).click();

    await expect(
      popup.getByText(/Sign in to Jira in Chrome first, then click Connect again/i),
    ).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Open Jira to sign in' })).toBeVisible();
  });

  test('connects using API Token mode from Options Connection page', async ({
    openOptions,
    mockServer,
  }) => {
    const options = await openOptions('#connection');

    await expect(
      options.getByRole('heading', { name: 'Connect your Jira Cloud site' }),
    ).toBeVisible();

    await options.locator('#qbrief-site-input').fill('demo');
    await options.getByRole('radio', { name: 'API token' }).click();

    await options.locator('#qbrief-email-input').fill('alex@demo.atlassian.net');
    await options.locator('#qbrief-token-input').fill('ATATT3xDemoToken123');

    await options.getByRole('button', { name: 'Connect site' }).click();

    await expect(options.getByText('Connected', { exact: true }).first()).toBeVisible();
    await expect(options.getByText('API token')).toBeVisible();
    await expect(options.getByText(/Connected as Alex Rivera/i)).toBeVisible();

    const myselfReq = mockServer.requests.find(
      (r) => r.method === 'GET' && r.pathname === '/rest/api/3/myself',
    );
    expect(myselfReq?.headers.authorization).toMatch(/^Basic /);
  });
});
