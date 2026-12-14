import { expect, test } from './fixtures';

test.describe('Popup Triage & Queue Management', () => {
  test.beforeEach(async ({ resetExtension, connectDemoSite }) => {
    await resetExtension();
    await connectDemoSite({ unreadKeys: ['SUP-102'] });
  });

  test('displays issues, opens selected ticket detail, and marks clicked issue read', async ({
    openPopup,
  }) => {
    const popup = await openPopup();

    const queueSelect = popup.getByRole('combobox', { name: 'Select queue' });
    await queueSelect.selectOption('demo-recently-updated');

    const sup101 = popup.locator('[data-issue-key="SUP-101"]');
    const sup102 = popup.locator('[data-issue-key="SUP-102"]');
    const eng201 = popup.locator('[data-issue-key="ENG-201"]');

    await expect(sup101).toBeVisible();
    await expect(sup102).toBeVisible();
    await expect(eng201).toBeVisible();

    // Unread dot present initially on newly polled issues
    await expect(sup102.getByLabel('Unread')).toBeVisible();

    await sup102.click();
    await expect(
      popup.getByRole('heading', { name: 'Provision laptop for new hire' }),
    ).toBeVisible();
    await expect(sup102.getByLabel('Unread')).toHaveCount(0);
  });

  test('filters issues with search input, quick filter, and sort selector', async ({
    openPopup,
  }) => {
    const popup = await openPopup();
    await popup.getByRole('combobox', { name: 'Select queue' }).selectOption('demo-recently-updated');

    await expect(popup.locator('[data-issue-row="true"]')).toHaveCount(4);

    // Search by keyword
    const searchInput = popup.getByPlaceholder('Filter issues or enter KEY-123…');
    await searchInput.fill('webhook');
    await expect(popup.locator('[data-issue-row="true"]')).toHaveCount(1);
    await expect(popup.locator('[data-issue-key="ENG-201"]')).toBeVisible();

    await popup.getByRole('button', { name: 'Clear filter' }).click();
    await expect(popup.locator('[data-issue-row="true"]')).toHaveCount(4);

    // Quick filter: Unassigned
    const filterSelect = popup.getByRole('combobox', { name: 'Filter issues' });
    await filterSelect.selectOption('unassigned');
    await expect(popup.locator('[data-issue-row="true"]')).toHaveCount(1);
    await expect(popup.locator('[data-issue-key="SUP-102"]')).toBeVisible();

    // Quick filter: Mine
    await filterSelect.selectOption('mine');
    await expect(popup.locator('[data-issue-row="true"]')).toHaveCount(2);
    await expect(popup.locator('[data-issue-key="SUP-101"]')).toBeVisible();
    await expect(popup.locator('[data-issue-key="ENG-202"]')).toBeVisible();

    await filterSelect.selectOption('all');

    // Sort by Key
    await popup.getByRole('combobox', { name: 'Sort issues' }).selectOption('key');
    const firstRowKey = await popup
      .locator('[data-issue-row="true"]')
      .first()
      .getAttribute('data-issue-key');
    expect(firstRowKey).toBe('ENG-201');
  });

  test('adds custom JQL queue, starred Jira filter, and JSM queue via Queue Manager', async ({
    openPopup,
  }) => {
    const popup = await openPopup();

    // Open Queue Manager from queue selector
    await popup.getByRole('combobox', { name: 'Select queue' }).selectOption('__manage_queues__');
    await expect(popup.getByText('Queues', { exact: true })).toBeVisible();

    // 1. Add custom JQL queue
    await popup.getByRole('button', { name: 'JQL', exact: true }).click();
    await popup.locator('#rail-queue-name').fill('ENG Bugs');
    await popup.locator('#rail-queue-jql').fill('project = ENG AND issuetype = Bug ORDER BY updated DESC');
    await popup.getByRole('button', { name: 'Add queue' }).click();
    await expect(popup.getByText('ENG Bugs')).toBeVisible();

    // 2. Discover & add Starred Jira Filter
    await popup.getByRole('button', { name: 'Filters', exact: true }).click();
    await expect(popup.getByText('All Active Tickets')).toBeVisible();
    await expect(popup.getByText('Support Escalations')).toBeVisible();
    await popup.getByRole('button', { name: 'Add', exact: true }).first().click();
    await expect(popup.getByText('Added', { exact: true }).first()).toBeVisible();

    // 3. Discover & add JSM Queue
    await popup.getByRole('button', { name: 'JSM', exact: true }).click();
    await expect(popup.getByText('All Open Support')).toBeVisible();
    await popup.getByRole('button', { name: 'Add', exact: true }).first().click();
    await expect(popup.getByText('Added', { exact: true }).first()).toBeVisible();

    // Return to issue list and select the newly added JSM queue
    await popup.getByRole('button', { name: 'Back to issues' }).click();
    const queueSelect = popup.getByRole('combobox', { name: 'Select queue' });
    const jsmOption = queueSelect.locator('option', { hasText: 'All Open Support' });
    const jsmOptionValue = await jsmOption.getAttribute('value');
    expect(jsmOptionValue).toBeTruthy();

    await queueSelect.selectOption(jsmOptionValue!);
    await expect(popup.locator('[data-issue-key="SUP-101"]')).toBeVisible();
    await expect(popup.locator('[data-issue-key="SUP-102"]')).toBeVisible();
    await expect(popup.locator('[data-issue-key="ENG-201"]')).toHaveCount(0);
  });

  test('paginates long queues with sticky pagination controls based on Display pageSize', async ({
    mockServer,
    openOptions,
    openPopup,
  }) => {
    // Configure 10 issues per page in Options -> Display
    const options = await openOptions('#display');
    const pageSizeSelect = options.locator('#qbrief-page-size-select');
    await pageSizeSelect.selectOption('10');
    await expect(pageSizeSelect).toHaveValue('10');

    // Seed 11 additional issues so Recently Updated has 15 issues total (> 10 per page)
    mockServer.seedExtraIssues(11);

    const popup = await openPopup();
    await popup.getByRole('combobox', { name: 'Select queue' }).selectOption('demo-recently-updated');
    await popup.getByRole('button', { name: 'Sync queue' }).click();

    const pagination = popup.getByRole('navigation', { name: 'Issue list pagination' });
    await expect(pagination).toBeVisible();
    await expect(pagination.getByText('1–10 of 15')).toBeVisible();
    await expect(pagination.getByText('1 / 2')).toBeVisible();
    await expect(popup.locator('[data-issue-row="true"]')).toHaveCount(10);

    const prevBtn = pagination.getByRole('button', { name: 'Previous page' });
    const nextBtn = pagination.getByRole('button', { name: 'Next page' });
    await expect(prevBtn).toBeDisabled();
    await expect(nextBtn).toBeEnabled();

    // Navigate to page 2
    await nextBtn.click();
    await expect(pagination.getByText('11–15 of 15')).toBeVisible();
    await expect(pagination.getByText('2 / 2')).toBeVisible();
    await expect(popup.locator('[data-issue-row="true"]')).toHaveCount(5);
    await expect(prevBtn).toBeEnabled();
    await expect(nextBtn).toBeDisabled();

    // Navigate back to page 1
    await prevBtn.click();
    await expect(pagination.getByText('1–10 of 15')).toBeVisible();
    await expect(pagination.getByText('1 / 2')).toBeVisible();
    await expect(popup.locator('[data-issue-row="true"]')).toHaveCount(10);
  });
});
