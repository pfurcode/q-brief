import { describe, expect, it, vi } from 'vitest';
import type { AdfDoc } from '../adf/types.ts';
import { ApiError } from '../api/client.ts';
import { getIssueDetail } from '../api/jira.ts';
import {
  discoverJsmQueues,
  fetchJsmQueueIssues,
  getRequestSla,
  listServiceDesks,
} from '../api/jsm.ts';
import type { SiteConfig } from '../storage/schema.ts';

const SITE: SiteConfig = {
  id: 'default',
  baseUrl: 'https://acme.atlassian.net',
  authMode: 'session',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('listServiceDesks', () => {
  it('returns available: true and mapped service desks on 200', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        values: [
          { id: '1', projectId: '10000', projectName: 'IT Support', projectKey: 'IT' },
          { id: 2, projectId: 10001, projectName: 'HR Help', projectKey: 'HR' },
        ],
        isLastPage: true,
      }),
    );

    const res = await listServiceDesks(SITE, undefined, mockFetch);
    expect(res).toEqual({
      available: true,
      serviceDesks: [
        { id: '1', projectId: '10000', projectName: 'IT Support', projectKey: 'IT' },
        { id: '2', projectId: '10001', projectName: 'HR Help', projectKey: 'HR' },
      ],
    });
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/servicedeskapi/servicedesk?start=0&limit=50',
    );
  });

  it('degrades gracefully on 403 FORBIDDEN', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ message: 'Forbidden' }, 403));

    const res = await listServiceDesks(SITE, undefined, mockFetch);
    expect(res).toEqual({ available: false, serviceDesks: [] });
  });

  it('degrades gracefully on 404 Not Found', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ message: 'Not found' }, 404));

    const res = await listServiceDesks(SITE, undefined, mockFetch);
    expect(res).toEqual({ available: false, serviceDesks: [] });
  });

  it('rethrows non-JSM-availability errors like 401 SESSION_EXPIRED', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ message: 'Unauthorized' }, 401));

    await expect(listServiceDesks(SITE, undefined, mockFetch)).rejects.toMatchObject({
      code: 'SESSION_EXPIRED',
    });
  });
});

describe('discoverJsmQueues', () => {
  it('lists service desks and fetches queues for each with concurrency <= 2', async () => {
    let activeQueueRequests = 0;
    let maxConcurrentQueueRequests = 0;

    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/servicedesk?start=0&limit=50')) {
        return jsonResponse({
          values: [
            { id: '1', projectId: '10', projectName: 'IT Desk', projectKey: 'IT' },
            { id: '2', projectId: '20', projectName: 'HR Desk', projectKey: 'HR' },
            { id: '3', projectId: '30', projectName: 'Ops Desk', projectKey: 'OPS' },
          ],
        });
      }

      activeQueueRequests += 1;
      maxConcurrentQueueRequests = Math.max(maxConcurrentQueueRequests, activeQueueRequests);
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeQueueRequests -= 1;

      if (url.includes('/servicedesk/1/queue')) {
        return jsonResponse({
          values: [{ id: '101', name: 'All Open', jql: 'resolution = Unresolved', issueCount: 12 }],
        });
      }
      if (url.includes('/servicedesk/2/queue')) {
        return jsonResponse({
          values: [{ id: '201', name: 'Onboarding', jql: 'project = HR', issueCount: 4 }],
        });
      }
      return jsonResponse({
        values: [{ id: '301', name: 'Incidents', jql: 'project = OPS', issueCount: 7 }],
      });
    });

    const result = await discoverJsmQueues(SITE, undefined, mockFetch);
    expect(result.available).toBe(true);
    expect(maxConcurrentQueueRequests).toBeLessThanOrEqual(2);
    expect(result.serviceDesks).toHaveLength(3);
    expect(result.serviceDesks[0].queues).toEqual([
      {
        id: '101',
        name: 'All Open',
        jql: 'resolution = Unresolved',
        issueCount: 12,
        serviceDeskId: '1',
        serviceDeskName: 'IT Desk',
      },
    ]);
    expect(result.serviceDesks[2].queues[0].serviceDeskName).toBe('Ops Desk');
  });

  it('returns available: false when JSM is not installed', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 404));
    const result = await discoverJsmQueues(SITE, undefined, mockFetch);
    expect(result).toEqual({ available: false, serviceDesks: [] });
  });
});

describe('fetchJsmQueueIssues', () => {
  it('fetches and normalizes JSM queue issues with isJsmRequest: true', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        size: 1,
        start: 0,
        limit: 25,
        isLastPage: false,
        values: [
          {
            id: '20001',
            key: 'IT-99',
            fields: {
              summary: 'VPN access request',
              issuetype: { name: 'Service Request' },
              status: {
                id: '100',
                name: 'Waiting for support',
                statusCategory: { key: 'new' },
              },
              priority: { id: '3', name: 'Medium' },
              assignee: null,
              project: { key: 'IT' },
              created: '2026-02-01T08:00:00Z',
              updated: '2026-02-01T09:00:00Z',
            },
          },
        ],
      }),
    );

    const result = await fetchJsmQueueIssues(SITE, '1', '101', {
      start: 0,
      limit: 25,
      fetchImpl: mockFetch,
    });

    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/servicedeskapi/servicedesk/1/queue/101/issue?start=0&limit=25',
    );
    expect(result.isLastPage).toBe(false);
    expect(result.totalCount).toBe(1);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({
      id: '20001',
      key: 'IT-99',
      summary: 'VPN access request',
      projectKey: 'IT',
      isJsmRequest: true,
    });
  });

  it('batch-enriches missing issueType icons via /rest/api/3/search/jql', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/rest/servicedeskapi/servicedesk/1/queue/101/issue')) {
        return jsonResponse({
          size: 1,
          start: 0,
          limit: 25,
          isLastPage: true,
          values: [
            {
              id: '20002',
              key: 'LORSD-43627',
              fields: {
                summary: 'Urgent bug',
                status: {
                  id: '100',
                  name: 'Open',
                  statusCategory: { key: 'new' },
                },
                project: { key: 'LORSD' },
                created: '2026-02-01T08:00:00Z',
                updated: '2026-02-01T09:00:00Z',
              },
            },
          ],
        });
      }
      if (url.includes('/rest/api/3/search/jql')) {
        return jsonResponse({
          issues: [
            {
              id: '20002',
              key: 'LORSD-43627',
              fields: {
                issuetype: {
                  name: 'Bug',
                  iconUrl: 'https://acme.atlassian.net/icons/bug.svg',
                },
              },
            },
          ],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await fetchJsmQueueIssues(SITE, '1', '101', {
      fetchImpl: mockFetch,
    });

    expect(result.issues[0].issueType).toEqual({
      name: 'Bug',
      iconUrl: 'https://acme.atlassian.net/icons/bug.svg',
    });
  });
});

describe('getRequestSla', () => {
  it('maps ongoing (normal, breached, paused) and last completed cycles into SlaMetric[]', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        values: [
          {
            id: '1',
            name: 'Time to first response',
            ongoingCycle: {
              breached: false,
              paused: false,
              remainingTime: { millis: 3_600_000, friendly: '1h' },
            },
          },
          {
            id: '2',
            name: 'Time to resolution',
            ongoingCycle: {
              breached: true,
              paused: false,
              remainingTime: { millis: -900_000, friendly: '-15m' },
            },
          },
          {
            id: '3',
            name: 'Waiting on customer SLA',
            ongoingCycle: {
              breached: false,
              paused: true,
              remainingTime: { millis: 7_200_000, friendly: '2h' },
            },
          },
          {
            id: '4',
            name: 'Initial triage',
            completedCycles: [
              {
                breached: true,
                paused: false,
                remainingTime: { millis: -60_000, friendly: '-1m' },
              },
              {
                breached: false,
                paused: false,
                remainingTime: { millis: 600_000, friendly: '10m' },
              },
            ],
          },
        ],
      }),
    );

    const result = await getRequestSla(SITE, 'IT-99', undefined, mockFetch);
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/servicedeskapi/request/IT-99/sla',
    );
    expect(result).toEqual({
      isJsmRequest: true,
      slas: [
        {
          id: '1',
          name: 'Time to first response',
          breached: false,
          paused: false,
          completed: false,
          remainingMillis: 3_600_000,
          friendlyRemaining: '1h',
        },
        {
          id: '2',
          name: 'Time to resolution',
          breached: true,
          paused: false,
          completed: false,
          remainingMillis: -900_000,
          friendlyRemaining: '-15m',
        },
        {
          id: '3',
          name: 'Waiting on customer SLA',
          breached: false,
          paused: true,
          completed: false,
          remainingMillis: 7_200_000,
          friendlyRemaining: '2h',
        },
        {
          id: '4',
          name: 'Initial triage',
          breached: false,
          paused: false,
          completed: true,
          remainingMillis: 600_000,
          friendlyRemaining: '10m',
        },
      ],
    });
  });

  it('returns isJsmRequest: true even when HTTP 200 has zero SLAs', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ values: [] }));
    expect(await getRequestSla(SITE, 'IT-100', undefined, mockFetch)).toEqual({
      isJsmRequest: true,
      slas: [],
    });
  });

  it('returns { isJsmRequest: false, slas: [] } gracefully on 403 and 404', async () => {
    const mock403 = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 403));
    const mock404 = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 404));

    expect(await getRequestSla(SITE, 'ENG-1', undefined, mock403)).toEqual({
      isJsmRequest: false,
      slas: [],
    });
    expect(await getRequestSla(SITE, 'ENG-1', undefined, mock404)).toEqual({
      isJsmRequest: false,
      slas: [],
    });
  });

  it('rethrows other errors', async () => {
    const mock401 = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 401));
    await expect(getRequestSla(SITE, 'ENG-1', undefined, mock401)).rejects.toBeInstanceOf(ApiError);
  });
});

describe('getIssueDetail', () => {
  it('normalizes ADF description, reporter, labels, and internal vs public comments', async () => {
    const descriptionDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Detailed steps to reproduce' }],
        },
      ],
    };

    const internalCommentDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Internal investigation note' }],
        },
      ],
    };

    const publicCommentDoc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'We are looking into this!' }],
        },
      ],
    };

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        id: '30001',
        key: 'IT-42',
        fields: {
          summary: 'Cannot connect to office Wi-Fi',
          description: descriptionDoc,
          issuetype: { name: 'Incident' },
          status: { id: '3', name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          priority: { id: '2', name: 'High' },
          assignee: {
            accountId: 'acc-agent',
            displayName: 'Agent Smith',
            avatarUrls: { '48x48': 'https://acme.atlassian.net/agent.png' },
          },
          reporter: {
            accountId: 'acc-cust',
            displayName: 'Jane Reporter',
            avatarUrls: { '32x32': 'https://acme.atlassian.net/jane.png' },
          },
          project: { key: 'IT' },
          labels: ['network', 'wifi'],
          created: '2026-02-01T10:00:00Z',
          updated: '2026-02-01T12:00:00Z',
          comment: {
            comments: [
              {
                id: 'c-1',
                author: {
                  accountId: 'acc-agent',
                  displayName: 'Agent Smith',
                  avatarUrls: { '48x48': 'https://acme.atlassian.net/agent.png' },
                },
                body: internalCommentDoc,
                created: '2026-02-01T10:30:00Z',
                updated: '2026-02-01T10:35:00Z',
                jsdPublic: false,
              },
              {
                id: 'c-2',
                author: {
                  accountId: 'acc-agent',
                  displayName: 'Agent Smith',
                },
                body: publicCommentDoc,
                created: '2026-02-01T11:00:00Z',
                updated: '2026-02-01T11:00:00Z',
                jsdPublic: true,
              },
              {
                id: 'c-3',
                author: {
                  displayName: 'Standard Jira User',
                },
                body: 'Plain text fallback comment',
                created: '2026-02-01T11:30:00Z',
              },
            ],
          },
        },
      }),
    );

    const detail = await getIssueDetail(SITE, 'IT-42', undefined, mockFetch);

    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/issue/IT-42?fields=summary,description,status,priority,assignee,reporter,issuetype,comment,created,updated,project,labels,parent,subtasks,issuelinks,attachment,timetracking',
    );
    expect(detail.key).toBe('IT-42');
    expect(detail.description).toEqual(descriptionDoc);
    expect(detail.reporter).toEqual({
      accountId: 'acc-cust',
      displayName: 'Jane Reporter',
      avatarUrl: 'https://acme.atlassian.net/jane.png',
    });
    expect(detail.labels).toEqual(['network', 'wifi']);
    expect(detail.comments).toEqual([
      {
        id: 'c-1',
        author: {
          accountId: 'acc-agent',
          displayName: 'Agent Smith',
          avatarUrl: 'https://acme.atlassian.net/agent.png',
        },
        body: internalCommentDoc,
        created: '2026-02-01T10:30:00Z',
        updated: '2026-02-01T10:35:00Z',
        isInternal: true,
      },
      {
        id: 'c-2',
        author: {
          accountId: 'acc-agent',
          displayName: 'Agent Smith',
        },
        body: publicCommentDoc,
        created: '2026-02-01T11:00:00Z',
        updated: '2026-02-01T11:00:00Z',
        isInternal: false,
      },
      {
        id: 'c-3',
        author: {
          displayName: 'Standard Jira User',
        },
        body: 'Plain text fallback comment',
        created: '2026-02-01T11:30:00Z',
        updated: '2026-02-01T11:30:00Z',
        isInternal: false,
      },
    ]);
  });
});
