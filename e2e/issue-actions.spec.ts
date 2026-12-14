import { expect, test } from './fixtures';

test.describe('Issue Actions & JSM Details', () => {
  test.beforeEach(async ({ resetExtension, connectDemoSite }) => {
    await resetExtension();
    await connectDemoSite();
  });

  test('transitions issue status and persists mutation in mock Jira backend', async ({
    openPopup,
    mockServer,
  }) => {
    const popup = await openPopup();

    // SUP-101 is selected by default on My Open Issues
    await expect(popup.getByRole('heading', { name: 'VPN authentication failing on macOS' })).toBeVisible();

    const statusButton = popup.getByRole('button', {
      name: /Status: Open\. Click to change status/i,
    });
    await expect(statusButton).toBeVisible();
    await statusButton.click();

    await popup.getByRole('menuitem', { name: /In Progress/i }).click();

    await expect(
      popup.getByRole('button', { name: /Status: In Progress\. Click to change status/i }),
    ).toBeVisible();

    expect(
      mockServer.requests.some(
        (r) => r.method === 'POST' && r.pathname === '/rest/api/3/issue/SUP-101/transitions',
      ),
    ).toBe(true);
  });

  test('assigns an unassigned issue to current user', async ({ openPopup, mockServer }) => {
    const popup = await openPopup();
    await popup.getByRole('combobox', { name: 'Select queue' }).selectOption('demo-recently-updated');

    await popup.locator('[data-issue-key="SUP-102"]').click();
    await expect(popup.getByRole('heading', { name: 'Provision laptop for new hire' })).toBeVisible();

    await popup.getByRole('button', { name: 'Change assignee' }).click();
    await popup.getByRole('button', { name: 'Assign to me' }).click();

    await expect(popup.getByRole('button', { name: 'Change assignee' })).toContainText(
      'Alex Rivera',
    );

    const assignReq = mockServer.requests.find(
      (r) => r.method === 'PUT' && r.pathname === '/rest/api/3/issue/SUP-102/assignee',
    );
    expect(assignReq).toBeDefined();
    expect(assignReq?.body).toEqual({ accountId: 'acc-alex' });
  });

  test('posts internal note and public customer reply on JSM request', async ({
    openPopup,
    mockServer,
  }) => {
    const popup = await openPopup();

    await expect(popup.getByRole('heading', { name: 'VPN authentication failing on macOS' })).toBeVisible();

    // JSM safety invariant: defaults to Internal note
    const internalBtn = popup.getByRole('button', { name: 'Internal note', exact: true });
    const publicBtn = popup.getByRole('button', { name: 'Reply to customer', exact: true });
    await expect(internalBtn).toHaveAttribute('aria-pressed', 'true');

    const composerInput = popup.getByPlaceholder('Add an internal note (visible to team only)…');
    await composerInput.fill('Checked SAML logs from Okta.');
    await popup.getByRole('button', { name: 'Post internal note' }).click();

    await expect(popup.getByText('Checked SAML logs from Okta.')).toBeVisible();

    // Switch to Reply to customer and send a public reply
    await publicBtn.click();
    await expect(publicBtn).toHaveAttribute('aria-pressed', 'true');
    const publicInput = popup.getByPlaceholder('Reply to customer (visible in portal & email)…');
    await publicInput.fill('Could you try re-authenticating now?');
    await popup.getByRole('button', { name: 'Send customer reply' }).click();

    await expect(popup.getByText('Could you try re-authenticating now?')).toBeVisible();

    const commentPosts = mockServer.requests.filter(
      (r) => r.method === 'POST' && r.pathname === '/rest/api/3/issue/SUP-101/comment',
    );
    expect(commentPosts).toHaveLength(2);
  });

  test('displays JSM SLA strip and loads History, Work log, and Approvals tabs', async ({
    openPopup,
    mockServer,
  }) => {
    const popup = await openPopup();

    await expect(popup.getByRole('region', { name: 'SLAs' })).toBeVisible();
    await expect(popup.getByText('Time to first response')).toBeVisible();
    await expect(popup.getByText('2h 15m')).toBeVisible();

    // History tab
    await popup.getByRole('tab', { name: 'History' }).click();
    await expect(popup.getByText('Medium')).toBeVisible();

    // Work log tab
    await popup.getByRole('tab', { name: 'Work log' }).click();
    await expect(popup.getByText('30m')).toBeVisible();
    await expect(popup.getByText('Reviewed Okta SAML trace logs.')).toBeVisible();

    // Prominent pending approval banner visible immediately on ticket load
    const approvalBanner = popup.getByRole('region', { name: 'Pending approvals' });
    await expect(approvalBanner).toBeVisible();
    await expect(approvalBanner.getByText('Your approval is required')).toBeVisible();
    await expect(approvalBanner.getByText('Security Exception Approval')).toBeVisible();

    // Approve directly from the banner and verify auto-refresh of ticket status
    await approvalBanner.getByRole('button', { name: 'Approve' }).click();
    await expect(approvalBanner).toBeHidden();
    await expect(
      popup.getByRole('button', { name: /Status: In Progress\. Click to change status/i }),
    ).toBeVisible();

    // Approvals tab reflects the updated decision
    await popup.getByRole('tab', { name: 'Approvals' }).click();
    await expect(popup.getByText('Security Exception Approval')).toBeVisible();
    await expect(popup.getByText('Approved', { exact: true }).first()).toBeVisible();

    expect(
      mockServer.requests.some(
        (r) =>
          r.method === 'POST' &&
          r.pathname === '/rest/servicedeskapi/request/SUP-101/approval/appr-1',
      ),
    ).toBe(true);
  });

  test('logs work, edits a worklog entry, and deletes it', async ({ openPopup, mockServer }) => {
    const popup = await openPopup();

    await expect(
      popup.getByRole('heading', { name: 'VPN authentication failing on macOS' }),
    ).toBeVisible();

    // Open Log work via the ticket action bar button
    await popup.getByRole('button', { name: 'Log work' }).first().click();

    const logWorkForm = popup.getByRole('form', { name: 'Log work' });
    await expect(logWorkForm).toBeVisible();

    // Fill time spent and work description
    await logWorkForm.getByLabel(/Time spent/i).fill('1h 30m');
    await logWorkForm.getByLabel(/Work description/i).fill('Debugged SAML assertion timeout.');
    await logWorkForm.getByRole('button', { name: 'Log work' }).click();

    await expect(popup.getByText('1h 30m', { exact: true })).toBeVisible();
    await expect(popup.getByText('Debugged SAML assertion timeout.')).toBeVisible();
    expect(
      mockServer.requests.some(
        (r) => r.method === 'POST' && r.pathname === '/rest/api/3/issue/SUP-101/worklog',
      ),
    ).toBe(true);

    // Edit the newly created worklog entry
    const newEntry = popup
      .locator('article')
      .filter({ hasText: 'Debugged SAML assertion timeout.' });
    await newEntry.getByRole('button', { name: 'Edit worklog' }).click();

    const editForm = popup.getByRole('form', { name: 'Edit worklog' });
    await editForm.getByLabel(/Time spent/i).fill('2h');
    await editForm.getByLabel(/Work description/i).fill('Fixed SAML assertion clock skew.');
    await editForm.getByRole('button', { name: 'Save' }).click();

    await expect(popup.getByText('Fixed SAML assertion clock skew.')).toBeVisible();
    expect(
      mockServer.requests.some(
        (r) =>
          r.method === 'PUT' && /^\/rest\/api\/3\/issue\/SUP-101\/worklog\/.+/.test(r.pathname),
      ),
    ).toBe(true);

    // Delete the edited worklog entry
    const editedEntry = popup
      .locator('article')
      .filter({ hasText: 'Fixed SAML assertion clock skew.' });
    await editedEntry.getByRole('button', { name: 'Delete worklog' }).click();
    await editedEntry.getByRole('button', { name: 'Delete', exact: true }).click();

    await expect(popup.getByText('Fixed SAML assertion clock skew.')).toBeHidden();
    expect(
      mockServer.requests.some(
        (r) =>
          r.method === 'DELETE' && /^\/rest\/api\/3\/issue\/SUP-101\/worklog\/.+/.test(r.pathname),
      ),
    ).toBe(true);
  });

  test('toggles watch status, manages JSM participants, and uploads an attachment', async ({
    openPopup,
    mockServer,
  }) => {
    const popup = await openPopup();

    await expect(
      popup.getByRole('heading', { name: 'VPN authentication failing on macOS' }),
    ).toBeVisible();

    // 1. Watch / Unwatch toggle
    const watchBtn = popup.getByRole('button', { name: 'Watch', exact: true });
    await expect(watchBtn).toBeVisible();
    await expect(watchBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(watchBtn).toContainText('1');

    await watchBtn.click();

    const unwatchBtn = popup.getByRole('button', { name: 'Stop watching', exact: true });
    await expect(unwatchBtn).toBeVisible();
    await expect(unwatchBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(unwatchBtn).toContainText('2');
    expect(
      mockServer.requests.some(
        (r) => r.method === 'POST' && r.pathname === '/rest/api/3/issue/SUP-101/watchers',
      ),
    ).toBe(true);

    await unwatchBtn.click();
    await expect(popup.getByRole('button', { name: 'Watch', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(
      mockServer.requests.some(
        (r) => r.method === 'DELETE' && r.pathname === '/rest/api/3/issue/SUP-101/watchers',
      ),
    ).toBe(true);

    // 2. Add & remove JSM request participant
    await popup.getByRole('button', { name: 'Add participant' }).click();
    const participantInput = popup.getByPlaceholder('Search people to add…');
    await expect(participantInput).toBeVisible();
    await participantInput.fill('Sam');

    await popup.getByRole('option', { name: 'Sam Chen' }).click();
    await expect(
      popup.getByRole('button', { name: /Remove participant: Sam Chen/i }),
    ).toBeVisible();
    expect(
      mockServer.requests.some(
        (r) =>
          r.method === 'POST' && r.pathname === '/rest/servicedeskapi/request/SUP-101/participant',
      ),
    ).toBe(true);

    await popup.getByRole('button', { name: /Remove participant: Sam Chen/i }).click();
    await expect(
      popup.getByRole('button', { name: /Remove participant: Sam Chen/i }),
    ).toBeHidden();
    expect(
      mockServer.requests.some(
        (r) =>
          r.method === 'DELETE' &&
          r.pathname === '/rest/servicedeskapi/request/SUP-101/participant',
      ),
    ).toBe(true);

    // 3. Upload an attachment
    const fileInput = popup.locator('input[type="file"][aria-label="Upload"]');
    await fileInput.setInputFiles({
      name: 'diagnostics.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('VPN SAML diagnostic output'),
    });

    await expect(popup.getByRole('link', { name: /diagnostics\.txt/i })).toBeVisible();
    expect(
      mockServer.requests.some(
        (r) => r.method === 'POST' && r.pathname === '/rest/api/3/issue/SUP-101/attachments',
      ),
    ).toBe(true);
  });
});
