import { describe, expect, it, vi } from 'vitest';
import {
  addIssueWorklog,
  deleteIssueWorklog,
  formatJiraWorklogStarted,
  getIssuePermissions,
  isValidJiraDuration,
  updateIssueWorklog,
} from '../api/jira.ts';
import type { SiteConfig } from '../storage/schema.ts';

const SITE: SiteConfig = {
  id: 'site-1',
  baseUrl: 'https://acme.atlassian.net',
  authMode: 'session',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('worklog duration & started helpers', () => {
  it('validates Jira duration strings accurately', () => {
    expect(isValidJiraDuration('15m')).toBe(true);
    expect(isValidJiraDuration('1h 30m')).toBe(true);
    expect(isValidJiraDuration('1.5h')).toBe(true);
    expect(isValidJiraDuration('2d')).toBe(true);
    expect(isValidJiraDuration('1w 2d 3h 45m')).toBe(true);
    expect(isValidJiraDuration('  2H  15M  ')).toBe(true);

    expect(isValidJiraDuration('')).toBe(false);
    expect(isValidJiraDuration('   ')).toBe(false);
    expect(isValidJiraDuration('0m')).toBe(false);
    expect(isValidJiraDuration('0h 0m')).toBe(false);
    expect(isValidJiraDuration('30')).toBe(false);
    expect(isValidJiraDuration('1y')).toBe(false);
    expect(isValidJiraDuration('-1h')).toBe(false);
    expect(isValidJiraDuration('1h foo')).toBe(false);
  });

  it('formats Jira started timestamps without colon in timezone offset', () => {
    const already = '2026-12-13T14:30:00.000+0100';
    expect(formatJiraWorklogStarted(already)).toBe(already);

    const formatted = formatJiraWorklogStarted(new Date(2026, 11, 13, 14, 30, 0, 0));
    expect(formatted).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{4}$/);
    expect(formatted.startsWith('2026-12-13T14:30:00.000')).toBe(true);

    const fromLocal = formatJiraWorklogStarted('2026-12-13T09:15');
    expect(fromLocal).toMatch(/^2026-12-13T09:15:00\.000[+-]\d{4}$/);

    expect(() => formatJiraWorklogStarted('not-a-date')).toThrow();
  });
});

describe('worklog Jira API actions', () => {
  it('addIssueWorklog posts timeSpent, formatted started, ADF comment, and adjustEstimate query params', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          id: 'wl-42',
          author: {
            accountId: 'acc-1',
            displayName: 'Alex',
            avatarUrls: { '32x32': 'https://acme.atlassian.net/avatar.png' },
          },
          timeSpent: '1h 30m',
          timeSpentSeconds: 5400,
          started: '2026-12-13T10:00:00.000+0000',
          created: '2026-12-13T10:05:00.000+0000',
          comment: {
            type: 'doc',
            version: 1,
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Investigated VPN' }] }],
          },
        },
        201,
      ),
    );

    const entry = await addIssueWorklog(
      SITE,
      'SUP-101',
      {
        timeSpent: '1h 30m',
        started: '2026-12-13T10:00:00.000+0000',
        commentText: 'Investigated VPN',
        adjustEstimate: 'new',
        newEstimate: '2h',
      },
      undefined,
      mockFetch,
    );

    expect(entry).toMatchObject({
      id: 'wl-42',
      timeSpent: '1h 30m',
      timeSpentSeconds: 5400,
      started: '2026-12-13T10:00:00.000+0000',
      author: { accountId: 'acc-1', displayName: 'Alex' },
    });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(
      'https://acme.atlassian.net/rest/api/3/issue/SUP-101/worklog?adjustEstimate=new&newEstimate=2h',
    );
    expect(init?.method).toBe('POST');
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.timeSpent).toBe('1h 30m');
    expect(body.started).toBe('2026-12-13T10:00:00.000+0000');
    expect(body.comment).toMatchObject({ type: 'doc', version: 1 });
  });

  it('addIssueWorklog rejects invalid duration before calling fetch', async () => {
    const mockFetch = vi.fn<typeof fetch>();
    await expect(
      addIssueWorklog(SITE, 'SUP-101', { timeSpent: 'invalid' }, undefined, mockFetch),
    ).rejects.toThrow(/valid Jira duration/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('updateIssueWorklog puts updated timeSpent and clears empty comment with empty ADF doc', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        id: 'wl-42',
        author: { accountId: 'acc-1', displayName: 'Alex' },
        timeSpent: '2h',
        timeSpentSeconds: 7200,
        started: '2026-12-13T10:00:00.000+0000',
        created: '2026-12-13T10:05:00.000+0000',
        updated: '2026-12-13T11:00:00.000+0000',
      }),
    );

    const updated = await updateIssueWorklog(
      SITE,
      'SUP-101',
      'wl-42',
      {
        timeSpent: '2h',
        commentText: '',
        adjustEstimate: 'leave',
      },
      undefined,
      mockFetch,
    );

    expect(updated.timeSpent).toBe('2h');
    expect(updated.updated).toBe('2026-12-13T11:00:00.000+0000');
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(
      'https://acme.atlassian.net/rest/api/3/issue/SUP-101/worklog/wl-42?adjustEstimate=leave',
    );
    expect(init?.method).toBe('PUT');
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.comment).toEqual({ type: 'doc', version: 1, content: [] });
  });

  it('deleteIssueWorklog sends DELETE to worklog endpoint', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    await deleteIssueWorklog(SITE, 'SUP-101', 'wl-42', undefined, mockFetch);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/SUP-101/worklog/wl-42');
    expect(init?.method).toBe('DELETE');
  });

  it('getIssuePermissions requests and maps worklog permissions', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        permissions: {
          ADD_COMMENTS: { havePermission: true },
          ASSIGN_ISSUES: { havePermission: true },
          TRANSITION_ISSUES: { havePermission: true },
          EDIT_ISSUES: { havePermission: true },
          WORK_ON_ISSUES: { havePermission: true },
          EDIT_OWN_WORKLOGS: { havePermission: true },
          EDIT_ALL_WORKLOGS: { havePermission: false },
          DELETE_OWN_WORKLOGS: { havePermission: true },
          DELETE_ALL_WORKLOGS: { havePermission: false },
        },
      }),
    );

    const perms = await getIssuePermissions(SITE, 'SUP-101', undefined, mockFetch);
    expect(mockFetch.mock.calls[0][0]).toContain('WORK_ON_ISSUES');
    expect(perms).toMatchObject({
      canLogWork: true,
      canEditOwnWorklogs: true,
      canEditAllWorklogs: false,
      canDeleteOwnWorklogs: true,
      canDeleteAllWorklogs: false,
    });
  });
});
