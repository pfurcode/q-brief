import { describe, expect, it, vi } from 'vitest';
import {
  buildAssetsFieldPayload,
  detectCustomFieldKind,
  discoverCustomFields,
  discoverCustomFieldsFromIssue,
  extractAssetRefsFromFields,
  extractIssueCustomFields,
  extractSummaryCustomFields,
  resolveAssetObjectLabels,
  syncAssetsForFields,
  updateIssueCustomField,
} from '../api/customFields.ts';
import { getIssueDetail, searchJql } from '../api/jira.ts';
import {
  mergeAssetLabels,
  mergeCustomFields,
  mergeFieldAssetIds,
  normalizeAssetObjectId,
  sanitizeAssetLabels,
  sanitizeCustomFields,
  sanitizeFieldAssetIds,
  type CustomFieldConfig,
  type SiteConfig,
} from '../storage/schema.ts';

const TEST_SITE: SiteConfig = {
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

describe('custom fields schema helpers', () => {
  it('normalizes asset object IDs from bare, workspace-prefixed, and schema-prefixed keys', () => {
    expect(normalizeAssetObjectId('12345')).toBe('12345');
    expect(normalizeAssetObjectId('ws-abc:12345')).toBe('12345');
    expect(normalizeAssetObjectId('LOR-12345')).toBe('12345');
    expect(normalizeAssetObjectId('  ')).toBe('');
  });

  it('sanitizes and deduplicates custom field configs', () => {
    const cleaned = sanitizeCustomFields([
      { id: 'customfield_10057', label: 'Solution Group', kind: 'assets', enabled: true, showInList: true },
      { id: 'customfield_10057', label: 'Duplicate', kind: 'text', enabled: false, showInList: false },
      { id: 'summary', label: 'Not custom', kind: 'text' },
      { id: 'customfield_10058', label: '', kind: 'invalid' },
    ]);

    expect(cleaned).toEqual([
      { id: 'customfield_10057', label: 'Solution Group', kind: 'assets', enabled: true, showInList: true },
      { id: 'customfield_10058', label: 'customfield_10058', kind: 'other', enabled: true, showInList: false },
    ]);
  });

  it('merges custom fields while preserving existing user customizations', () => {
    const existing: CustomFieldConfig[] = [
      { id: 'customfield_10057', label: 'My SG', kind: 'assets', enabled: true, showInList: true },
    ];
    const incoming: CustomFieldConfig[] = [
      { id: 'customfield_10057', label: 'Solution Group', kind: 'assets', enabled: false, showInList: false },
      { id: 'customfield_10058', label: 'Affected Service', kind: 'assets', enabled: true, showInList: false },
    ];

    const merged = mergeCustomFields(existing, incoming);
    expect(merged).toHaveLength(2);
    expect(merged[0].label).toBe('My SG');
    expect(merged[0].showInList).toBe(true);
    expect(merged[1].id).toBe('customfield_10058');
  });

  it('sanitizes and merges asset labels with normalized keys', () => {
    const clean = sanitizeAssetLabels({
      'LOR-101': 'IT Workplace',
      'ws-1:102': 'SAP Basis',
      '': 'Ignore',
      '103': '   ',
    });
    expect(clean).toEqual({
      '101': 'IT Workplace',
      '102': 'SAP Basis',
    });

    const merged = mergeAssetLabels(clean, { '102': 'SAP Core', '104': 'Network' });
    expect(merged).toEqual({
      '101': 'IT Workplace',
      '102': 'SAP Core',
      '104': 'Network',
    });
  });
});

describe('custom fields discovery and Assets resolution', () => {
  it('detects Assets CMDB and standard custom field kinds', () => {
    expect(
      detectCustomFieldKind({
        type: 'array',
        custom: 'com.atlassian.jira.plugins.cmdb:cmdb-object-cftype',
      }),
    ).toBe('assets');
    expect(detectCustomFieldKind({ type: 'option' })).toBe('select');
    expect(detectCustomFieldKind({ type: 'array', items: 'option' })).toBe('multiselect');
    expect(detectCustomFieldKind({ type: 'user' })).toBe('user');
    expect(detectCustomFieldKind({ type: 'date' })).toBe('date');
    expect(detectCustomFieldKind({ type: 'number' })).toBe('number');
    expect(detectCustomFieldKind({ type: 'string' })).toBe('text');
  });

  it('discovers custom fields via GET /rest/api/3/field without admin filters', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse([
        { id: 'summary', name: 'Summary', schema: { type: 'string' } },
        {
          id: 'customfield_10057',
          name: 'Solution Group',
          schema: { type: 'array', custom: 'com.atlassian.jira.plugins.cmdb:cmdb-object-cftype' },
        },
        {
          id: 'customfield_10058',
          name: 'Affected Service',
          schema: { type: 'array', custom: 'com.atlassian.jira.plugins.cmdb:cmdb-object-cftype' },
        },
      ]),
    );

    const fields = await discoverCustomFields(TEST_SITE, undefined, fetchMock as typeof fetch);
    expect(fields.map((f) => `${f.id}:${f.kind}`)).toEqual([
      'customfield_10058:assets',
      'customfield_10057:assets',
    ]);
  });

  it('discovers custom fields from a sample issue via ?expand=names', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        names: {
          summary: 'Summary',
          customfield_10057: 'Solution Group',
          customfield_10099: 'Empty Field',
        },
        fields: {
          summary: 'Printer broken',
          customfield_10057: [{ workspaceId: 'ws-1', objectId: '501' }],
          customfield_10099: null,
        },
      }),
    );

    const fields = await discoverCustomFieldsFromIssue(
      TEST_SITE,
      'SUP-123',
      undefined,
      fetchMock as typeof fetch,
    );
    expect(fields).toEqual([
      { id: 'customfield_10057', name: 'Solution Group', kind: 'assets', hasValue: true },
      { id: 'customfield_10099', name: 'Empty Field', kind: 'other', hasValue: false },
    ]);
  });

  it('resolves missing Assets labels and degrades gracefully on 403', async () => {
    const refs = extractAssetRefsFromFields(
      [
        {
          customfield_10057: [{ workspaceId: 'ws-1', objectId: '101' }],
          customfield_10058: [{ workspaceId: 'ws-1', objectId: '202' }],
        },
      ],
      ['customfield_10057', 'customfield_10058'],
    );
    expect(refs).toHaveLength(2);

    const okFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/object/202')) {
        return jsonResponse({ id: '202', label: 'SC: Email & Calendar' });
      }
      return jsonResponse({}, 404);
    });

    const { resolved } = await resolveAssetObjectLabels(
      TEST_SITE,
      refs,
      { '101': 'Cached Group' },
      { fetchImpl: okFetch as typeof fetch },
    );
    expect(resolved).toEqual({ '202': 'SC: Email & Calendar' });
    expect(okFetch).toHaveBeenCalledTimes(1);

    // 403 forbidden degrades cleanly without throwing
    const forbiddenFetch = vi.fn(async () => jsonResponse({ message: 'Forbidden' }, 403));
    const forbiddenResult = await resolveAssetObjectLabels(
      TEST_SITE,
      [{ workspaceId: 'ws-1', objectId: '999' }],
      {},
      { fetchImpl: forbiddenFetch as typeof fetch },
    );
    expect(forbiddenResult.resolved).toEqual({});
  });

  it('normalizes Assets, cascading selects, multiselects, and omits empty fields', () => {
    const configs: CustomFieldConfig[] = [
      { id: 'customfield_1', label: 'Solution Group', kind: 'assets', enabled: true, showInList: true },
      { id: 'customfield_2', label: 'Category', kind: 'select', enabled: true, showInList: false },
      { id: 'customfield_3', label: 'Empty', kind: 'text', enabled: true, showInList: true },
    ];
    const rawFields = {
      customfield_1: [{ workspaceId: 'ws-1', objectId: '101' }],
      customfield_2: { value: 'Hardware', child: { value: 'Laptop' } },
      customfield_3: null,
    };

    const detailValues = extractIssueCustomFields(rawFields, configs, { '101': 'Workplace IT' });
    expect(detailValues).toEqual([
      {
        id: 'customfield_1',
        label: 'Solution Group',
        kind: 'assets',
        text: 'Workplace IT',
        items: ['Workplace IT'],
        assetObjectIds: ['101'],
      },
      {
        id: 'customfield_2',
        label: 'Category',
        kind: 'select',
        text: 'Hardware › Laptop',
      },
    ]);

    const listValues = extractSummaryCustomFields(rawFields, configs, { '101': 'Workplace IT' });
    expect(listValues).toEqual([
      { id: 'customfield_1', label: 'Solution Group', text: 'Workplace IT' },
    ]);
  });

  it('wires custom fields and Assets resolution into getIssueDetail and searchJql', async () => {
    const configs: CustomFieldConfig[] = [
      { id: 'customfield_10057', label: 'Solution Group', kind: 'assets', enabled: true, showInList: true },
    ];
    const resolvedCapture: Record<string, string> = {};

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rest/api/3/issue/SUP-1')) {
        return jsonResponse({
          id: '1',
          key: 'SUP-1',
          fields: {
            summary: 'VPN issue',
            status: { id: '1', name: 'Open', statusCategory: { key: 'new' } },
            issuetype: { name: 'Incident' },
            project: { key: 'SUP', projectTypeKey: 'service_desk' },
            created: '2026-12-01T10:00:00.000Z',
            updated: '2026-12-01T11:00:00.000Z',
            customfield_10057: [{ workspaceId: 'ws-9', objectId: '777' }],
          },
        });
      }
      if (url.includes('/rest/api/3/search/jql')) {
        return jsonResponse({
          issues: [
            {
              id: '1',
              key: 'SUP-1',
              fields: {
                summary: 'VPN issue',
                status: { id: '1', name: 'Open', statusCategory: { key: 'new' } },
                issuetype: { name: 'Incident' },
                project: { key: 'SUP' },
                created: '2026-12-01T10:00:00.000Z',
                updated: '2026-12-01T11:00:00.000Z',
                customfield_10057: [{ workspaceId: 'ws-9', objectId: '777' }],
              },
            },
          ],
        });
      }
      if (url.includes('/gateway/api/jsm/assets/workspace/ws-9/v1/object/777')) {
        return jsonResponse({ id: '777', label: 'Network & VPN' });
      }
      return jsonResponse({}, 404);
    });

    const detail = await getIssueDetail(TEST_SITE, 'SUP-1', undefined, fetchMock as typeof fetch, {
      customFields: configs,
      assetLabels: {},
      onResolvedAssets: (r) => Object.assign(resolvedCapture, r),
    });

    expect(detail.customFields).toEqual([
      {
        id: 'customfield_10057',
        label: 'Solution Group',
        kind: 'assets',
        text: 'Network & VPN',
        items: ['Network & VPN'],
        assetObjectIds: ['777'],
      },
    ]);
    expect(resolvedCapture).toEqual({ '777': 'Network & VPN' });

    const search = await searchJql(TEST_SITE, 'project = SUP', {
      fetchImpl: fetchMock as typeof fetch,
      customFields: configs,
      assetLabels: resolvedCapture,
    });
    expect(search.issues[0].customFields).toEqual([
      { id: 'customfield_10057', label: 'Solution Group', text: 'Network & VPN' },
    ]);
  });

  it('sanitizes and merges per-field Assets objectId lists', () => {
    const clean = sanitizeFieldAssetIds({
      customfield_10057: ['LOR-61303', 'ws:61303', '61304'],
      invalid_key: ['123'],
    });
    expect(clean).toEqual({ customfield_10057: ['61303', '61304'] });

    const merged = mergeFieldAssetIds(clean, { customfield_10057: ['61304', '61305'] });
    expect(merged).toEqual({ customfield_10057: ['61303', '61304', '61305'] });
  });

  it('bulk-syncs Assets catalog via JQL + AQL and updates custom fields via PUT', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rest/api/3/search/jql')) {
        return jsonResponse({
          isLast: true,
          issues: [
            { fields: { customfield_10057: [{ workspaceId: 'ws-1', objectId: '61303' }] } },
          ],
        });
      }
      if (url.endsWith('/v1/object/61303')) {
        return jsonResponse({ id: '61303', label: 'IT Workplace', objectType: { id: '42' } });
      }
      if (url.includes('/v1/object/aql')) {
        return jsonResponse({
          isLast: true,
          values: [
            { id: '61303', label: 'IT Workplace' },
            { id: '61304', label: 'SAP Basis' },
          ],
        });
      }
      if (url.includes('/rest/api/3/issue/SUP-1') && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { fields: Record<string, unknown> };
        expect(body.fields.customfield_10057).toEqual([
          { workspaceId: 'ws-1', id: 'ws-1:61304', objectId: '61304' },
        ]);
        return new Response(null, { status: 204 });
      }
      return jsonResponse({}, 404);
    });

    const syncRes = await syncAssetsForFields(TEST_SITE, ['customfield_10057'], {}, {
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(syncRes.forbidden).toBe(false);
    expect(syncRes.workspaceId).toBe('ws-1');
    expect(syncRes.resolved).toEqual({ '61303': 'IT Workplace', '61304': 'SAP Basis' });
    expect(syncRes.fieldAssetIds).toEqual({ customfield_10057: ['61303', '61304'] });

    const payload = buildAssetsFieldPayload(['61304'], 'ws-1');
    await updateIssueCustomField(
      TEST_SITE,
      'SUP-1',
      'customfield_10057',
      payload,
      undefined,
      fetchMock as typeof fetch,
    );
  });

  it('falls back to GET /v1/object/{id} when AQL POST returns 403 from service worker', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rest/api/3/search/jql')) {
        return jsonResponse({
          isLast: true,
          issues: [
            { fields: { customfield_10057: [{ workspaceId: 'ws-1', objectId: '61303' }] } },
            { fields: { customfield_10057: [{ workspaceId: 'ws-1', objectId: '61304' }] } },
          ],
        });
      }
      if (url.includes('/v1/object/aql')) {
        return jsonResponse({ message: 'Forbidden' }, 403);
      }
      if (url.endsWith('/v1/object/61303')) {
        return jsonResponse({ id: '61303', label: 'IT Workplace', objectType: { id: '42' } });
      }
      if (url.endsWith('/v1/object/61304')) {
        return jsonResponse({ id: '61304', label: 'SAP Basis', objectType: { id: '42' } });
      }
      return jsonResponse({}, 404);
    });

    const syncRes = await syncAssetsForFields(TEST_SITE, ['customfield_10057'], {}, {
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(syncRes.forbidden).toBe(false);
    expect(syncRes.resolved).toEqual({ '61303': 'IT Workplace', '61304': 'SAP Basis' });
    expect(syncRes.fieldAssetIds).toEqual({ customfield_10057: ['61303', '61304'] });
  });
});
