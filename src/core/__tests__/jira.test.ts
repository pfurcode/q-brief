import { describe, expect, it, vi } from 'vitest';
import {
  discoverSpaces,
  getApproximateCount,
  getIssueDetail,
  getMyself,
  getSiteBranding,
  normalizeIssue,
  normalizeLinkedIssueRef,
  SEARCH_FIELDS,
  searchJql,
  type RawJiraIssue,
} from '../api/jira.ts';
import type { SiteConfig } from '../storage/schema.ts';

const SITE: SiteConfig = {
  id: 'default',
  baseUrl: 'https://acme.atlassian.net',
  authMode: 'session',
};

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('normalizeIssue', () => {
  it('maps a full raw Jira issue payload into IssueSummary', () => {
    const raw: RawJiraIssue = {
      id: '10001',
      key: 'ENG-42',
      fields: {
        summary: 'Fix OAuth callback redirect',
        issuetype: { name: 'Bug', iconUrl: 'https://acme.atlassian.net/bug.png' },
        status: {
          id: '3',
          name: 'In Progress',
          statusCategory: { key: 'indeterminate' },
        },
        priority: { id: '2', name: 'High', iconUrl: 'https://acme.atlassian.net/high.png' },
        assignee: {
          accountId: 'acc-1',
          displayName: 'Alice Dev',
          avatarUrls: { '48x48': 'https://acme.atlassian.net/avatar48.png' },
        },
        project: { key: 'ENG' },
        updated: '2026-01-10T10:00:00.000+0000',
        created: '2026-01-09T09:00:00.000+0000',
      },
    };

    expect(normalizeIssue(raw)).toEqual({
      id: '10001',
      key: 'ENG-42',
      summary: 'Fix OAuth callback redirect',
      issueType: { name: 'Bug', iconUrl: 'https://acme.atlassian.net/bug.png' },
      status: { id: '3', name: 'In Progress', categoryKey: 'indeterminate' },
      priority: { id: '2', name: 'High', iconUrl: 'https://acme.atlassian.net/high.png' },
      assignee: {
        accountId: 'acc-1',
        displayName: 'Alice Dev',
        avatarUrl: 'https://acme.atlassian.net/avatar48.png',
      },
      projectKey: 'ENG',
      updated: '2026-01-10T10:00:00.000+0000',
      created: '2026-01-09T09:00:00.000+0000',
    });
  });

  it('handles missing optional fields and unknown status category safely', () => {
    const raw: RawJiraIssue = {
      id: '10002',
      key: 'SUP-7',
      fields: {
        summary: 'Unassigned ticket',
        status: { id: '1', name: 'Triage', statusCategory: { key: 'custom-cat' } },
        assignee: null,
        priority: null,
      },
    };

    const result = normalizeIssue(raw);
    expect(result.status.categoryKey).toBe('undefined');
    expect(result.assignee).toBeNull();
    expect(result.priority).toBeUndefined();
    expect(result.projectKey).toBe('SUP');
    expect(result.issueType.name).toBe('Issue');
  });

  it('extracts projectName and sanitized projectAvatarUrl from fields.project', () => {
    const withAvatar = normalizeIssue({
      id: '10003',
      key: 'ENG-99',
      fields: {
        summary: 'With project logo',
        project: {
          key: 'ENG',
          name: ' Engineering ',
          avatarUrls: {
            '48x48': 'https://acme.atlassian.net/rest/api/3/universal_avatar/view/type/project/avatar/10400',
            '24x24': 'https://acme.atlassian.net/small.png',
          },
        },
      },
    });
    expect(withAvatar.projectName).toBe('Engineering');
    expect(withAvatar.projectAvatarUrl).toBe(
      'https://acme.atlassian.net/rest/api/3/universal_avatar/view/type/project/avatar/10400',
    );

    const withUnsafeAvatar = normalizeIssue({
      id: '10004',
      key: 'ENG-100',
      fields: {
        summary: 'Unsafe logo URL',
        project: {
          key: 'ENG',
          avatarUrls: { '48x48': 'javascript:alert(1)' },
        },
      },
    });
    expect(withUnsafeAvatar.projectAvatarUrl).toBeUndefined();
  });
});

describe('Jira Cloud v3 API functions', () => {
  it('getMyself calls GET /rest/api/3/myself and sets jsmAvailable: false', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        accountId: 'acc-99',
        displayName: 'Bob Ops',
        emailAddress: 'bob@acme.com',
        avatarUrls: { '32x32': 'https://acme.atlassian.net/bob32.png' },
      }),
    );

    const user = await getMyself(SITE, undefined, mockFetch);
    expect(user).toEqual({
      accountId: 'acc-99',
      displayName: 'Bob Ops',
      emailAddress: 'bob@acme.com',
      avatarUrl: 'https://acme.atlassian.net/bob32.png',
      jsmAvailable: false,
    });
    expect(mockFetch.mock.calls[0][0]).toBe('https://acme.atlassian.net/rest/api/3/myself');
  });

  it('searchJql posts explicit SEARCH_FIELDS to /rest/api/3/search/jql', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        issues: [
          {
            id: '1',
            key: 'ENG-1',
            fields: {
              summary: 'First issue',
              status: { id: '1', name: 'To Do', statusCategory: { key: 'new' } },
              project: { key: 'ENG' },
              updated: '2026-01-10T00:00:00Z',
              created: '2026-01-09T00:00:00Z',
            },
          },
        ],
        nextPageToken: 'tok-2',
        isLast: false,
      }),
    );

    const res = await searchJql(SITE, 'assignee = currentUser()', {
      maxResults: 25,
      nextPageToken: 'tok-1',
      fetchImpl: mockFetch,
    });

    expect(res.issues).toHaveLength(1);
    expect(res.issues[0].key).toBe('ENG-1');
    expect(res.nextPageToken).toBe('tok-2');
    expect(res.isLast).toBe(false);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/search/jql');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      jql: 'assignee = currentUser()',
      maxResults: 25,
      fields: [...SEARCH_FIELDS],
      nextPageToken: 'tok-1',
    });
  });

  it('getApproximateCount posts to /rest/api/3/search/approximate-count', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ count: 137 }));

    const count = await getApproximateCount(SITE, 'project = ENG', undefined, mockFetch);
    expect(count).toBe(137);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/search/approximate-count');
    expect(JSON.parse(init?.body as string)).toEqual({ jql: 'project = ENG' });
  });

  it('discoverSpaces paginates GET /rest/api/3/project/search until isLast and normalizes spaces', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          startAt: 0,
          maxResults: 100,
          total: 3,
          isLast: false,
          values: [
            {
              id: 10001,
              key: 'eng',
              name: 'Engineering',
              projectTypeKey: 'software',
              avatarUrls: { '48x48': 'https://acme.atlassian.net/eng.png' },
            },
            {
              id: '10002',
              key: 'OPS',
              name: 'IT Service Desk',
              projectTypeKey: 'service_desk',
              avatarUrls: { '32x32': 'javascript:alert(1)' },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          startAt: 2,
          maxResults: 100,
          total: 3,
          isLast: true,
          values: [
            {
              id: '10002',
              key: 'OPS',
              name: 'Duplicate OPS',
            },
            {
              id: '10003',
              key: 'HR',
              name: 'People Ops',
              projectTypeKey: 'business',
            },
          ],
        }),
      );

    const spaces = await discoverSpaces(SITE, undefined, mockFetch);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/project/search?maxResults=100&startAt=0&orderBy=name',
    );
    expect(mockFetch.mock.calls[1][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/project/search?maxResults=100&startAt=2&orderBy=name',
    );
    expect(spaces).toEqual([
      {
        id: '10001',
        key: 'ENG',
        name: 'Engineering',
        projectTypeKey: 'software',
        avatarUrl: 'https://acme.atlassian.net/eng.png',
      },
      {
        id: '10002',
        key: 'OPS',
        name: 'IT Service Desk',
        projectTypeKey: 'service_desk',
      },
      {
        id: '10003',
        key: 'HR',
        name: 'People Ops',
        projectTypeKey: 'business',
      },
    ]);
  });

  it('discoverSpaces stops after 5 pages max even if isLast remains false', async () => {
    let pageIdx = 0;
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () => {
      const idx = pageIdx++;
      return jsonResponse({
        startAt: idx,
        maxResults: 100,
        isLast: false,
        values: [{ id: String(idx + 1), key: `P${idx + 1}`, name: `Project ${idx + 1}` }],
      });
    });

    const spaces = await discoverSpaces(SITE, undefined, mockFetch);

    expect(mockFetch).toHaveBeenCalledTimes(5);
    expect(spaces.map((s) => s.key)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5']);
  });
});

describe('normalizeLinkedIssueRef', () => {
  it('extracts status, issueType, priority, and assignee with sanitized URLs', () => {
    const ref = normalizeLinkedIssueRef({
      key: 'ENG-101',
      fields: {
        summary: 'Implement SSO login',
        status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
        issuetype: { name: 'Story', iconUrl: 'https://acme.atlassian.net/story.png' },
        priority: { name: 'High', iconUrl: 'https://acme.atlassian.net/high.png' },
        assignee: {
          accountId: 'acc-7',
          displayName: 'Jane Doe',
          avatarUrls: { '32x32': 'https://acme.atlassian.net/jane32.png' },
        },
        updated: '2026-04-01T10:15:00.000Z',
      },
    });

    expect(ref).toEqual({
      key: 'ENG-101',
      summary: 'Implement SSO login',
      status: { name: 'In Progress', categoryKey: 'indeterminate' },
      issueType: { name: 'Story', iconUrl: 'https://acme.atlassian.net/story.png' },
      priority: { name: 'High', iconUrl: 'https://acme.atlassian.net/high.png' },
      assignee: {
        accountId: 'acc-7',
        displayName: 'Jane Doe',
        avatarUrl: 'https://acme.atlassian.net/jane32.png',
      },
      updated: '2026-04-01T10:15:00.000Z',
    });
  });

  it('drops non-http icon/avatar URLs and preserves explicit null assignee', () => {
    const ref = normalizeLinkedIssueRef({
      key: 'ENG-102',
      fields: {
        summary: 'Unassigned child',
        issuetype: { name: 'Task', iconUrl: 'javascript:alert(1)' },
        priority: { name: 'Low', iconUrl: 'data:image/svg+xml,<svg/>' },
        assignee: null,
      },
    });

    expect(ref).toEqual({
      key: 'ENG-102',
      summary: 'Unassigned child',
      issueType: { name: 'Task' },
      priority: { name: 'Low' },
      assignee: null,
    });
  });
});

describe('getIssueDetail related issues', () => {
  it('populates direction and typeName and enriches parent, subtasks, and linkedIssues with assignee and updated', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          id: '20001',
          key: 'ENG-50',
          fields: {
            summary: 'Parent story',
            issuetype: { name: 'Story' },
            status: { id: '3', name: 'In Progress', statusCategory: { key: 'indeterminate' } },
            project: { key: 'ENG' },
            parent: {
              key: 'ENG-1',
              fields: {
                summary: 'Auth Epic',
                status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
              },
            },
            issuelinks: [
              {
                id: '101',
                type: { name: 'Blocks', outward: 'blocks', inward: 'is blocked by' },
                outwardIssue: {
                  key: 'ENG-51',
                  fields: {
                    summary: 'Blocked task',
                    status: { name: 'To Do', statusCategory: { key: 'new' } },
                    priority: { name: 'Highest', iconUrl: 'https://acme.atlassian.net/highest.png' },
                  },
                },
              },
              {
                id: '102',
                type: { name: 'Relates', outward: 'relates to', inward: 'relates to' },
                inwardIssue: {
                  key: 'ENG-49',
                  fields: {
                    summary: 'Related bug',
                    issuetype: { name: 'Bug' },
                  },
                },
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          issues: [
            {
              id: '20000',
              key: 'ENG-1',
              fields: {
                summary: 'Auth Epic',
                assignee: {
                  accountId: 'acc-lead',
                  displayName: 'Bob Lead',
                  avatarUrls: { '48x48': 'https://acme.atlassian.net/bob.png' },
                },
                updated: '2026-04-01T08:00:00.000Z',
              },
            },
            {
              id: '20002',
              key: 'ENG-51',
              fields: {
                summary: 'Blocked task',
                assignee: {
                  accountId: 'acc-2',
                  displayName: 'Carol Eng',
                  avatarUrls: { '48x48': 'https://acme.atlassian.net/carol.png' },
                },
                updated: '2026-04-02T09:30:00.000Z',
              },
            },
            {
              id: '20003',
              key: 'ENG-49',
              fields: {
                summary: 'Related bug',
                assignee: null,
              },
            },
          ],
        }),
      );

    const detail = await getIssueDetail(SITE, 'ENG-50', undefined, mockFetch);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [enrichUrl, enrichInit] = mockFetch.mock.calls[1];
    expect(enrichUrl).toBe('https://acme.atlassian.net/rest/api/3/search/jql');
    expect(enrichInit?.method).toBe('POST');
    expect(JSON.parse(enrichInit?.body as string)).toEqual({
      jql: 'key in (ENG-1, ENG-51, ENG-49)',
      fields: ['summary', 'status', 'issuetype', 'priority', 'assignee', 'updated'],
      maxResults: 3,
    });

    expect(detail.childIssues).toBeUndefined();
    expect(detail.parent).toEqual({
      key: 'ENG-1',
      summary: 'Auth Epic',
      status: { name: 'In Progress', categoryKey: 'indeterminate' },
      assignee: {
        accountId: 'acc-lead',
        displayName: 'Bob Lead',
        avatarUrl: 'https://acme.atlassian.net/bob.png',
      },
      updated: '2026-04-01T08:00:00.000Z',
    });
    expect(detail.linkedIssues).toEqual([
      {
        id: '101',
        relation: 'blocks',
        direction: 'outward',
        typeName: 'Blocks',
        issue: {
          key: 'ENG-51',
          summary: 'Blocked task',
          status: { name: 'To Do', categoryKey: 'new' },
          priority: { name: 'Highest', iconUrl: 'https://acme.atlassian.net/highest.png' },
          assignee: {
            accountId: 'acc-2',
            displayName: 'Carol Eng',
            avatarUrl: 'https://acme.atlassian.net/carol.png',
          },
          updated: '2026-04-02T09:30:00.000Z',
        },
      },
      {
        id: '102',
        relation: 'relates to',
        direction: 'inward',
        typeName: 'Relates',
        issue: {
          key: 'ENG-49',
          summary: 'Related bug',
          issueType: { name: 'Bug' },
          assignee: null,
        },
      },
    ]);
  });

  it('skips related-issue enrichment when enrichRelatedIssues is false and gracefully degrades on enrichment error', async () => {
    const issuePayload = {
      id: '20001',
      key: 'ENG-50',
      fields: {
        summary: 'Parent story',
        issuetype: { name: 'Story' },
        status: { id: '3', name: 'In Progress', statusCategory: { key: 'indeterminate' } },
        project: { key: 'ENG' },
        issuelinks: [
          {
            id: '101',
            type: { name: 'Blocks', outward: 'blocks', inward: 'is blocked by' },
            outwardIssue: {
              key: 'ENG-51',
              fields: {
                summary: 'Blocked task',
                status: { name: 'To Do', statusCategory: { key: 'new' } },
              },
            },
          },
        ],
      },
    };

    const skipFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse(issuePayload));
    const skipped = await getIssueDetail(SITE, 'ENG-50', undefined, skipFetch, {
      enrichRelatedIssues: false,
    });
    expect(skipFetch).toHaveBeenCalledTimes(1);
    expect(skipped.linkedIssues?.[0]?.issue.assignee).toBeUndefined();

    const failingFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(issuePayload))
      .mockRejectedValueOnce(new Error('400 Bad Request'));
    const degraded = await getIssueDetail(SITE, 'ENG-50', undefined, failingFetch);
    expect(failingFetch).toHaveBeenCalledTimes(2);
    expect(degraded.linkedIssues?.[0]?.issue).toEqual({
      key: 'ENG-51',
      summary: 'Blocked task',
      status: { name: 'To Do', categoryKey: 'new' },
    });
  });

  it('fetches childIssues for Epics, deduplicates against subtasks, and merges assignee into matching subtasks', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          id: '30001',
          key: 'ENG-10',
          fields: {
            summary: 'Q2 Auth Overhaul',
            issuetype: { name: 'Epic' },
            status: { id: '3', name: 'In Progress', statusCategory: { key: 'indeterminate' } },
            project: { key: 'ENG' },
            subtasks: [
              {
                key: 'ENG-11',
                fields: {
                  summary: 'Already in subtasks',
                  status: { name: 'Done', statusCategory: { key: 'done' } },
                },
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          issues: [
            {
              id: '30002',
              key: 'ENG-11',
              fields: {
                summary: 'Already in subtasks',
                status: { name: 'Done', statusCategory: { key: 'done' } },
                assignee: null,
                updated: '2026-04-01T12:00:00.000Z',
              },
            },
            {
              id: '30003',
              key: 'ENG-12',
              fields: {
                summary: 'Add PKCE support',
                status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
                issuetype: { name: 'Story', iconUrl: 'https://acme.atlassian.net/story.png' },
                priority: { name: 'High', iconUrl: 'https://acme.atlassian.net/high.png' },
                assignee: {
                  accountId: 'acc-1',
                  displayName: 'Alice Dev',
                  avatarUrls: { '48x48': 'https://acme.atlassian.net/alice.png' },
                },
                updated: '2026-04-02T14:00:00.000Z',
              },
            },
          ],
        }),
      );

    const detail = await getIssueDetail(SITE, 'ENG-10', undefined, mockFetch);

    // No extra enrichment request needed because ENG-11 was already enriched via childIssues search
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [childUrl, childInit] = mockFetch.mock.calls[1];
    expect(childUrl).toBe('https://acme.atlassian.net/rest/api/3/search/jql');
    expect(childInit?.method).toBe('POST');
    expect(JSON.parse(childInit?.body as string)).toEqual({
      jql: 'parent = ENG-10 ORDER BY created ASC',
      fields: ['summary', 'status', 'issuetype', 'priority', 'assignee', 'updated'],
      maxResults: 50,
    });

    expect(detail.subtasks).toEqual([
      {
        key: 'ENG-11',
        summary: 'Already in subtasks',
        status: { name: 'Done', categoryKey: 'done' },
        assignee: null,
        updated: '2026-04-01T12:00:00.000Z',
      },
    ]);
    expect(detail.childIssues).toEqual([
      {
        key: 'ENG-12',
        summary: 'Add PKCE support',
        status: { name: 'In Progress', categoryKey: 'indeterminate' },
        issueType: { name: 'Story', iconUrl: 'https://acme.atlassian.net/story.png' },
        priority: { name: 'High', iconUrl: 'https://acme.atlassian.net/high.png' },
        assignee: {
          accountId: 'acc-1',
          displayName: 'Alice Dev',
          avatarUrl: 'https://acme.atlassian.net/alice.png',
        },
        updated: '2026-04-02T14:00:00.000Z',
      },
    ]);
  });

  it('gracefully degrades if Epic child search fails', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          id: '30010',
          key: 'ENG-20',
          fields: {
            summary: 'Resilient Epic',
            issuetype: { name: 'Epic' },
            status: { id: '1', name: 'To Do', statusCategory: { key: 'new' } },
            project: { key: 'ENG' },
          },
        }),
      )
      .mockRejectedValueOnce(new Error('503 Service Unavailable'));

    const detail = await getIssueDetail(SITE, 'ENG-20', undefined, mockFetch);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(detail.key).toBe('ENG-20');
    expect(detail.summary).toBe('Resilient Epic');
    expect(detail.childIssues).toBeUndefined();
  });
});

describe('getSiteBranding', () => {
  const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  function pngResponse(): Response {
    return new Response(PNG_BYTES, {
      status: 200,
      headers: { 'content-type': 'image/png' },
    });
  }

  it('fetches Look & Feel logo from jira.lf.logo.url and serverTitle', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/rest/api/3/serverInfo')) {
        return jsonResponse({ serverTitle: 'Acme Corp Jira' });
      }
      if (url.includes('application-properties?key=jira.lf.logo.url')) {
        return jsonResponse({ id: 'jira.lf.logo.url', value: '/s/abc/custom-logo.png' });
      }
      if (url === 'https://acme.atlassian.net/s/abc/custom-logo.png') {
        return pngResponse();
      }
      return new Response('Not found', { status: 404 });
    });

    const branding = await getSiteBranding(SITE, undefined, mockFetch);
    expect(branding.siteTitle).toBe('Acme Corp Jira');
    expect(branding.logoUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('falls back to /jira-logo-scaled.png when application-properties returns 403 for non-admins', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/rest/api/3/serverInfo')) {
        return jsonResponse({ serverTitle: 'Acme' });
      }
      if (url.includes('application-properties')) {
        return new Response(JSON.stringify({ errorMessages: ['Forbidden'] }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === 'https://acme.atlassian.net/jira-logo-scaled.png') {
        return pngResponse();
      }
      return new Response('Not found', { status: 404 });
    });

    const branding = await getSiteBranding(SITE, undefined, mockFetch);
    expect(branding.siteTitle).toBe('Acme');
    expect(branding.logoUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('falls back to trusted Atlassian CDN logo from HTML shell when scaled logo paths 404', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/rest/api/3/serverInfo')) {
        return jsonResponse({ serverTitle: 'Acme Cloud' });
      }
      if (url === 'https://acme.atlassian.net/jira/your-work') {
        return new Response(
          '<html><head><link rel="shortcut icon" href="https://site-admin-avatar-cdn.prod.public.atl-paas.net/avatars/240/org.png"></head></html>',
          { status: 200, headers: { 'content-type': 'text/html' } },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const branding = await getSiteBranding(SITE, undefined, mockFetch);
    expect(branding.siteTitle).toBe('Acme Cloud');
    expect(branding.logoUrl).toBe(
      'https://site-admin-avatar-cdn.prod.public.atl-paas.net/avatars/240/org.png',
    );
  });
});
