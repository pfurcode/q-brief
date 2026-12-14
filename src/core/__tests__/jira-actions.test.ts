import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.ts';
import {
  addJiraComment,
  assignIssue,
  getIssueEditMetaFields,
  getIssuePermissions,
  getIssueWatchers,
  getTransitions,
  matchMissingTransitionFields,
  searchMentionUsers,
  transitionIssue,
  unwatchIssue,
  uploadIssueAttachment,
  watchIssue,
} from '../api/jira.ts';
import { addJsmComment } from '../api/jsm.ts';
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

function noContentResponse(): Response {
  return new Response(null, { status: 204 });
}

describe('Jira and JSM write actions', () => {
  it('addJiraComment posts ADF payload with X-Atlassian-Token header and returns normalized IssueComment', async () => {
    const responseBody = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Fixed in ' },
            { type: 'text', text: 'v2.1', marks: [{ type: 'code' }] },
          ],
        },
      ],
    };

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          id: '5001',
          author: {
            accountId: 'acc-1',
            displayName: 'Alice Dev',
            avatarUrls: { '48x48': 'https://acme.atlassian.net/alice.png' },
          },
          body: responseBody,
          created: '2026-01-12T10:00:00.000+0000',
          updated: '2026-01-12T10:00:00.000+0000',
        },
        201,
      ),
    );

    const comment = await addJiraComment(SITE, 'ENG-42', 'Fixed in `v2.1`', undefined, mockFetch);

    expect(comment).toEqual({
      id: '5001',
      author: {
        accountId: 'acc-1',
        displayName: 'Alice Dev',
        avatarUrl: 'https://acme.atlassian.net/alice.png',
      },
      body: responseBody,
      created: '2026-01-12T10:00:00.000+0000',
      updated: '2026-01-12T10:00:00.000+0000',
      isInternal: false,
    });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/ENG-42/comment');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    const headers = init?.headers as Record<string, string>;
    expect(headers['X-Atlassian-Token']).toBe('no-check');
    expect(JSON.parse(init?.body as string)).toEqual({
      body: responseBody,
    });
  });

  it('addJsmComment posts ADF internal note (sd.public.comment internal: true) and returns isInternal: true', async () => {
    const adfBody = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Investigating root cause internally.' }],
        },
      ],
    };
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          id: '7001',
          body: adfBody,
          jsdPublic: false,
          author: {
            accountId: 'acc-2',
            displayName: 'Bob Agent',
            avatarUrls: { '32x32': 'https://acme.atlassian.net/bob32.png' },
          },
          created: '2026-01-12T11:00:00+0000',
        },
        201,
      ),
    );

    const comment = await addJsmComment(
      SITE,
      'SUP-9',
      'Investigating root cause internally.',
      false,
      undefined,
      mockFetch,
    );

    expect(comment).toEqual({
      id: '7001',
      author: {
        accountId: 'acc-2',
        displayName: 'Bob Agent',
        avatarUrl: 'https://acme.atlassian.net/bob32.png',
      },
      body: adfBody,
      created: '2026-01-12T11:00:00+0000',
      updated: '2026-01-12T11:00:00+0000',
      isInternal: true,
    });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/SUP-9/comment');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['X-Atlassian-Token']).toBe('no-check');
    expect(JSON.parse(init?.body as string)).toEqual({
      body: adfBody,
      properties: [
        {
          key: 'sd.public.comment',
          value: { internal: true },
        },
      ],
    });
  });

  it('addJsmComment posts ADF customer reply (sd.public.comment internal: false) and returns isInternal: false', async () => {
    const adfBody = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Your account has been unlocked.' }],
        },
      ],
    };
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          id: '7002',
          body: adfBody,
          jsdPublic: true,
          author: {
            accountId: 'acc-2',
            displayName: 'Bob Agent',
          },
          created: '2026-01-12T11:05:00Z',
        },
        201,
      ),
    );

    const comment = await addJsmComment(
      SITE,
      'SUP-9',
      'Your account has been unlocked.',
      true,
      undefined,
      mockFetch,
    );

    expect(comment.isInternal).toBe(false);
    expect(comment.body).toEqual(adfBody);

    const [, init] = mockFetch.mock.calls[0];
    expect(JSON.parse(init?.body as string)).toEqual({
      body: adfBody,
      properties: [
        {
          key: 'sd.public.comment',
          value: { internal: false },
        },
      ],
    });
  });

  it('getTransitions fetches and normalizes issue transitions', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        transitions: [
          {
            id: '21',
            name: 'Start Progress',
            to: { id: '3', name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          },
          {
            id: '31',
            name: 'Resolve',
            to: { id: '5', name: 'Done', statusCategory: { key: 'done' } },
          },
          {
            id: '41',
            name: 'Custom',
            to: { id: '9', name: 'Custom State', statusCategory: { key: 'unknown-cat' } },
          },
        ],
      }),
    );

    const transitions = await getTransitions(SITE, 'ENG-42', undefined, mockFetch);

    expect(transitions).toEqual([
      {
        id: '21',
        name: 'Start Progress',
        to: { id: '3', name: 'In Progress', categoryKey: 'indeterminate' },
      },
      {
        id: '31',
        name: 'Resolve',
        to: { id: '5', name: 'Done', categoryKey: 'done' },
      },
      {
        id: '41',
        name: 'Custom',
        to: { id: '9', name: 'Custom State', categoryKey: 'undefined' },
      },
    ]);
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/issue/ENG-42/transitions?expand=transitions.fields',
    );
  });

  it('getTransitions parses hasScreen and requiredFields (select, text, number, unsupported) skipping optional/defaulted fields', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        transitions: [
          {
            id: '31',
            name: 'Resolve Issue',
            hasScreen: true,
            to: { id: '5', name: 'Done', statusCategory: { key: 'done' } },
            fields: {
              resolution: {
                required: true,
                hasDefaultValue: false,
                name: 'Resolution',
                schema: { type: 'resolution' },
                allowedValues: [
                  { id: '10000', name: 'Done' },
                  { id: '10001', name: "Won't Do" },
                ],
              },
              customfield_10010: {
                required: true,
                hasDefaultValue: false,
                name: 'Root Cause',
                schema: { type: 'string' },
              },
              customfield_10011: {
                required: true,
                hasDefaultValue: false,
                name: 'Story Points',
                schema: { type: 'number' },
              },
              customfield_10012: {
                required: true,
                hasDefaultValue: false,
                name: 'Approver',
                schema: { type: 'user' },
              },
              optionalField: {
                required: false,
                hasDefaultValue: false,
                name: 'Optional',
                schema: { type: 'string' },
              },
              defaultedField: {
                required: true,
                hasDefaultValue: true,
                name: 'Has Default',
                schema: { type: 'string' },
              },
            },
          },
        ],
      }),
    );

    const transitions = await getTransitions(SITE, 'ENG-42', undefined, mockFetch);
    expect(transitions).toHaveLength(1);
    expect(transitions[0].hasScreen).toBe(true);
    expect(transitions[0].requiredFields).toEqual([
      {
        key: 'resolution',
        name: 'Resolution',
        kind: 'select',
        schemaType: 'resolution',
        allowedValues: [
          { id: '10000', label: 'Done' },
          { id: '10001', label: "Won't Do" },
        ],
      },
      {
        key: 'customfield_10010',
        name: 'Root Cause',
        kind: 'text',
        schemaType: 'string',
      },
      {
        key: 'customfield_10011',
        name: 'Story Points',
        kind: 'number',
        schemaType: 'number',
      },
      {
        key: 'customfield_10012',
        name: 'Approver',
        kind: 'unsupported',
        schemaType: 'user',
      },
    ]);
  });

  it('getTransitions parses multicheckboxes (array), name-only groups, and custom textarea required fields', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        transitions: [
          {
            id: '41',
            name: 'Request Approval',
            hasScreen: true,
            to: { id: '7', name: 'Waiting for approval', statusCategory: { key: 'indeterminate' } },
            fields: {
              customfield_10123: {
                required: true,
                hasDefaultValue: false,
                name: 'Approver Groups (Checkbox)',
                schema: {
                  type: 'array',
                  items: 'option',
                  custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multicheckboxes',
                },
                allowedValues: [
                  { id: '10200', value: 'IT Security' },
                  { id: '10201', value: 'Platform Ops' },
                ],
              },
              customfield_10124: {
                required: true,
                hasDefaultValue: false,
                name: 'CAB Groups',
                schema: {
                  type: 'array',
                  items: 'group',
                },
                allowedValues: [{ name: 'cab-approvers' }],
              },
              customfield_10125: {
                required: true,
                hasDefaultValue: false,
                name: 'Change Notes',
                schema: {
                  type: 'string',
                  custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea',
                },
              },
            },
          },
        ],
      }),
    );

    const transitions = await getTransitions(SITE, 'ENG-42', undefined, mockFetch);
    expect(transitions[0].requiredFields).toEqual([
      {
        key: 'customfield_10123',
        name: 'Approver Groups (Checkbox)',
        kind: 'multiselect',
        schemaType: 'array',
        allowedValues: [
          { id: '10200', label: 'IT Security' },
          { id: '10201', label: 'Platform Ops' },
        ],
      },
      {
        key: 'customfield_10124',
        name: 'CAB Groups',
        kind: 'multiselect',
        schemaType: 'array',
        valueFormat: 'name',
        allowedValues: [{ id: 'cab-approvers', label: 'cab-approvers' }],
      },
      {
        key: 'customfield_10125',
        name: 'Change Notes',
        kind: 'textarea',
        schemaType: 'string',
      },
    ]);
  });

  it('matches workflow-validator missing fields from screenFields or editmeta and saves viaEdit fields before transitioning', async () => {
    const editMetaFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        fields: {
          customfield_10999: {
            required: false,
            name: 'Approver Groups (Checkbox)',
            schema: {
              type: 'array',
              items: 'option',
              custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multicheckboxes',
            },
            allowedValues: [
              { id: '10500', value: 'IT Security' },
              { id: '10501', value: 'CAB' },
            ],
          },
          summary: {
            required: true,
            name: 'Summary',
            schema: { type: 'string', system: 'summary' },
          },
        },
      }),
    );

    const editFields = await getIssueEditMetaFields(SITE, 'ENG-42', undefined, editMetaFetch);
    const matched = matchMissingTransitionFields(
      'Field Approver Groups (Checkbox) is required.',
      editFields,
    );
    expect(matched).toEqual([
      {
        key: 'customfield_10999',
        name: 'Approver Groups (Checkbox)',
        kind: 'multiselect',
        schemaType: 'array',
        viaEdit: true,
        allowedValues: [
          { id: '10500', label: 'IT Security' },
          { id: '10501', label: 'CAB' },
        ],
      },
    ]);

    const transitionFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(noContentResponse())
      .mockResolvedValueOnce(noContentResponse());

    await transitionIssue(
      SITE,
      'ENG-42',
      '41',
      undefined,
      transitionFetch,
      undefined,
      { customfield_10999: [{ id: '10500' }] },
    );

    expect(transitionFetch).toHaveBeenCalledTimes(2);
    expect(transitionFetch.mock.calls[0][0]).toBe('https://acme.atlassian.net/rest/api/3/issue/ENG-42');
    expect(transitionFetch.mock.calls[0][1]?.method).toBe('PUT');
    expect(JSON.parse(String(transitionFetch.mock.calls[0][1]?.body))).toEqual({
      fields: { customfield_10999: [{ id: '10500' }] },
    });
    expect(transitionFetch.mock.calls[1][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/issue/ENG-42/transitions',
    );
    expect(transitionFetch.mock.calls[1][1]?.method).toBe('POST');
  });

  it('transitionIssue sends optional required fields in the POST payload', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(noContentResponse());

    await transitionIssue(SITE, 'ENG-42', '31', undefined, mockFetch, {
      resolution: { id: '10000' },
    });

    const [, init] = mockFetch.mock.calls[0];
    expect(JSON.parse(init?.body as string)).toEqual({
      transition: { id: '31' },
      fields: { resolution: { id: '10000' } },
    });
  });

  it('getIssuePermissions fetches and normalizes ADD_COMMENTS, ASSIGN_ISSUES, TRANSITION_ISSUES, EDIT_ISSUES, CREATE_ATTACHMENTS', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        permissions: {
          ADD_COMMENTS: { havePermission: true },
          ASSIGN_ISSUES: { havePermission: false },
          TRANSITION_ISSUES: { havePermission: true },
          EDIT_ISSUES: { havePermission: true },
          CREATE_ATTACHMENTS: { havePermission: true },
          EDIT_OWN_COMMENTS: { havePermission: true },
          EDIT_ALL_COMMENTS: { havePermission: false },
          DELETE_OWN_COMMENTS: { havePermission: true },
          DELETE_ALL_COMMENTS: { havePermission: false },
        },
      }),
    );

    const perms = await getIssuePermissions(SITE, 'ENG-42', undefined, mockFetch);
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/mypermissions?issueKey=ENG-42&permissions=ADD_COMMENTS,ASSIGN_ISSUES,TRANSITION_ISSUES,EDIT_ISSUES,EDIT_OWN_COMMENTS,EDIT_ALL_COMMENTS,DELETE_OWN_COMMENTS,DELETE_ALL_COMMENTS,WORK_ON_ISSUES,EDIT_OWN_WORKLOGS,EDIT_ALL_WORKLOGS,DELETE_OWN_WORKLOGS,DELETE_ALL_WORKLOGS,CREATE_ATTACHMENTS',
    );
    expect(perms).toEqual({
      canComment: true,
      canAssign: false,
      canTransition: true,
      canEdit: true,
      canAttach: true,
      canEditOwnComments: true,
      canEditAllComments: false,
      canDeleteOwnComments: true,
      canDeleteAllComments: false,
      canLogWork: false,
      canEditOwnWorklogs: false,
      canEditAllWorklogs: false,
      canDeleteOwnWorklogs: false,
      canDeleteAllWorklogs: false,
    });
  });

  it('rejects malformed or path-traversal issue keys before calling fetch', async () => {
    const mockFetch = vi.fn<typeof fetch>();

    await expect(getTransitions(SITE, '..', undefined, mockFetch)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    await expect(assignIssue(SITE, 'ENG-1/../../admin', null, undefined, mockFetch)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects invalid transition field keys and invalid assignIssue accountIds', async () => {
    const mockFetch = vi.fn<typeof fetch>();

    await expect(
      transitionIssue(SITE, 'ENG-42', '31', undefined, mockFetch, {
        constructor: 'bad',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    await expect(assignIssue(SITE, 'ENG-42', '', undefined, mockFetch)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    await expect(assignIssue(SITE, 'ENG-42', '-1', undefined, mockFetch)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('getTransitions classifies system description as unsupported and date fields as date', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        transitions: [
          {
            id: '51',
            name: 'Schedule',
            hasScreen: true,
            to: { id: '6', name: 'Scheduled', statusCategory: { key: 'indeterminate' } },
            fields: {
              description: {
                required: true,
                hasDefaultValue: false,
                name: 'Description',
                schema: { type: 'string', system: 'description' },
              },
              duedate: {
                required: true,
                hasDefaultValue: false,
                name: 'Due Date',
                schema: { type: 'date', system: 'duedate' },
              },
            },
          },
        ],
      }),
    );

    const transitions = await getTransitions(SITE, 'ENG-42', undefined, mockFetch);
    expect(transitions[0].requiredFields).toEqual([
      {
        key: 'description',
        name: 'Description',
        kind: 'unsupported',
        schemaType: 'string',
      },
      {
        key: 'duedate',
        name: 'Due Date',
        kind: 'date',
        schemaType: 'date',
      },
    ]);
  });

  it('searchMentionUsers filters active human Atlassian users and falls back to assignable search on 403', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ message: 'Forbidden' }, 403))
      .mockResolvedValueOnce(
        jsonResponse([
          {
            accountId: 'acc-1',
            displayName: 'Alice Smith',
            accountType: 'atlassian',
            active: true,
            avatarUrls: { '48x48': 'https://acme.atlassian.net/alice.png' },
          },
          {
            accountId: 'bot-1',
            displayName: 'Automation App',
            accountType: 'app',
            active: true,
          },
          {
            accountId: 'acc-inactive',
            displayName: 'Former User',
            accountType: 'atlassian',
            active: false,
          },
        ]),
      );

    const users = await searchMentionUsers(SITE, 'ENG-42', 'ali', undefined, mockFetch);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/user/search?query=ali&maxResults=10',
    );
    expect(mockFetch.mock.calls[1][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/user/assignable/search?issueKey=ENG-42&query=ali&maxResults=10',
    );
    expect(users).toEqual([
      {
        accountId: 'acc-1',
        displayName: 'Alice Smith',
        avatarUrl: 'https://acme.atlassian.net/alice.png',
      },
    ]);
  });

  it('transitionIssue posts transition id and resolves on 204 No Content', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(noContentResponse());

    await expect(transitionIssue(SITE, 'ENG-42', '31', undefined, mockFetch)).resolves.toBeUndefined();

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/ENG-42/transitions');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['X-Atlassian-Token']).toBe('no-check');
    expect(JSON.parse(init?.body as string)).toEqual({ transition: { id: '31' } });
  });

  it('transitionIssue surfaces 400 validation errors when required screen fields are missing', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          errorMessages: [],
          errors: { resolution: 'Resolution is required.' },
        },
        400,
      ),
    );

    await expect(transitionIssue(SITE, 'ENG-42', '31', undefined, mockFetch)).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiError &&
        err.code === 'VALIDATION_ERROR' &&
        err.status === 400 &&
        err.message.includes('Resolution is required.'),
    );
  });

  it('assignIssue assigns to an accountId and unassigns with null', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(noContentResponse())
      .mockResolvedValueOnce(noContentResponse());

    await assignIssue(SITE, 'ENG-42', 'acc-123', undefined, mockFetch);
    await assignIssue(SITE, 'ENG-42', null, undefined, mockFetch);

    expect(mockFetch).toHaveBeenCalledTimes(2);

    const [assignUrl, assignInit] = mockFetch.mock.calls[0];
    expect(assignUrl).toBe('https://acme.atlassian.net/rest/api/3/issue/ENG-42/assignee');
    expect(assignInit?.method).toBe('PUT');
    expect((assignInit?.headers as Record<string, string>)['X-Atlassian-Token']).toBe('no-check');
    expect(JSON.parse(assignInit?.body as string)).toEqual({ accountId: 'acc-123' });

    const [unassignUrl, unassignInit] = mockFetch.mock.calls[1];
    expect(unassignUrl).toBe('https://acme.atlassian.net/rest/api/3/issue/ENG-42/assignee');
    expect(unassignInit?.method).toBe('PUT');
    expect(JSON.parse(unassignInit?.body as string)).toEqual({ accountId: null });
  });

  it('getIssueWatchers fetches and normalizes watchCount and isWatching', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        watchCount: 4,
        isWatching: true,
        watchers: [],
      }),
    );

    const watchers = await getIssueWatchers(SITE, 'ENG-42', undefined, mockFetch);
    expect(watchers).toEqual({ watchCount: 4, isWatching: true });
    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://acme.atlassian.net/rest/api/3/issue/ENG-42/watchers',
    );
    expect(mockFetch.mock.calls[0][1]?.method).toBe('GET');
  });

  it('watchIssue posts to /watchers with Content-Type: application/json and X-Atlassian-Token header', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(noContentResponse());

    await expect(watchIssue(SITE, 'ENG-42', undefined, mockFetch)).resolves.toBeUndefined();

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/ENG-42/watchers');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
    const headers = init?.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['X-Atlassian-Token']).toBe('no-check');
  });

  it('unwatchIssue deletes /watchers with encoded accountId and rejects empty accountId', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(noContentResponse());

    await expect(
      unwatchIssue(SITE, 'ENG-42', '557058:abc-123', undefined, mockFetch),
    ).resolves.toBeUndefined();

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(
      'https://acme.atlassian.net/rest/api/3/issue/ENG-42/watchers?accountId=557058%3Aabc-123',
    );
    expect(init?.method).toBe('DELETE');

    await expect(unwatchIssue(SITE, 'ENG-42', '  ', undefined, mockFetch)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('uploadIssueAttachment posts multipart FormData without manual Content-Type and normalizes attachments', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse([
        {
          id: '9001',
          filename: 'screenshot.png',
          size: 1234,
          mimeType: 'image/png',
          content: 'https://acme.atlassian.net/rest/api/3/attachment/content/9001',
          thumbnail: 'https://acme.atlassian.net/rest/api/3/attachment/thumbnail/9001',
          created: '2026-02-01T12:00:00Z',
        },
      ]),
    );

    const bytes = new Uint8Array([137, 80, 78, 71]);
    const attachments = await uploadIssueAttachment(
      SITE,
      'ENG-42',
      { filename: 'screenshot.png', mimeType: 'image/png', bytes },
      undefined,
      mockFetch,
    );

    expect(attachments).toEqual([
      {
        id: '9001',
        filename: 'screenshot.png',
        size: 1234,
        mimeType: 'image/png',
        contentUrl: 'https://acme.atlassian.net/rest/api/3/attachment/content/9001',
        thumbnailUrl: 'https://acme.atlassian.net/rest/api/3/attachment/thumbnail/9001',
        created: '2026-02-01T12:00:00Z',
      },
    ]);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/ENG-42/attachments');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    const headers = init?.headers as Record<string, string>;
    expect(headers['X-Atlassian-Token']).toBe('no-check');
    expect(headers['Accept']).toBe('application/json');
    expect(headers['Content-Type']).toBeUndefined();
    expect(init?.body).toBeInstanceOf(FormData);
    const formData = init?.body as FormData;
    const uploadedFile = formData.get('file');
    expect(uploadedFile).toBeInstanceOf(File);
    expect((uploadedFile as File).name).toBe('screenshot.png');
  });

  it('uploadIssueAttachment supports api_token auth and rejects empty files or blank filenames', async () => {
    const tokenSite: SiteConfig = {
      id: 'tok',
      baseUrl: 'https://acme.atlassian.net',
      authMode: 'api_token',
    };
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse([]));

    await uploadIssueAttachment(
      tokenSite,
      'ENG-42',
      { filename: 'notes.txt', mimeType: 'text/plain', bytes: new Uint8Array([65, 66]) },
      { email: 'dev@acme.com', token: 'secret-token' },
      mockFetch,
    );

    const [, init] = mockFetch.mock.calls[0];
    expect(init?.credentials).toBe('omit');
    const headers = init?.headers as Record<string, string>;
    expect(headers['Authorization']).toMatch(/^Basic /);
    expect(headers['X-Atlassian-Token']).toBe('no-check');
    expect(headers['Content-Type']).toBeUndefined();

    await expect(
      uploadIssueAttachment(
        SITE,
        'ENG-42',
        { filename: '   ', mimeType: 'text/plain', bytes: new Uint8Array([1]) },
        undefined,
        mockFetch,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    await expect(
      uploadIssueAttachment(
        SITE,
        'ENG-42',
        { filename: 'empty.txt', mimeType: 'text/plain', bytes: new Uint8Array(0) },
        undefined,
        mockFetch,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
