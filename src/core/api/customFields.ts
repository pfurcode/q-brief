import { adfToEditableText } from '../adf/builder.ts';
import { isAdfDoc, type AdfDoc } from '../adf/types.ts';
import {
  isValidCustomFieldId,
  normalizeAssetObjectId,
  type ApiTokenCredentials,
  type CustomFieldConfig,
  type CustomFieldKind,
  type IssueSummaryCustomField,
  type SiteConfig,
} from '../storage/schema.ts';
import { ApiError, assertValidIssueKey, atlassianFetch } from './client.ts';

export interface DiscoveredCustomField {
  id: string;
  name: string;
  kind: CustomFieldKind;
  schemaCustom?: string;
  hasValue?: boolean;
}

export interface IssueCustomFieldValue {
  id: string;
  label: string;
  kind: CustomFieldKind;
  text: string;
  adf?: AdfDoc;
  items?: string[];
  assetObjectIds?: string[];
}

export interface AssetObjectRef {
  objectId: string;
  workspaceId?: string;
}

interface RawJiraField {
  id?: string;
  name?: string;
  custom?: boolean;
  schema?: {
    type?: string;
    items?: string;
    custom?: string;
  };
}

interface RawIssueWithNames {
  fields?: Record<string, unknown>;
  names?: Record<string, string>;
}

interface RawAssetsWorkspaceResponse {
  values?: Array<{ workspaceId?: string }>;
}

interface RawAssetObjectResponse {
  id?: string | number;
  label?: string;
  name?: string;
  objectKey?: string;
  objectType?: {
    id?: string | number;
    name?: string;
  };
}

interface RawAqlSearchResponse {
  values?: RawAssetObjectResponse[];
  objectEntries?: RawAssetObjectResponse[];
  isLast?: boolean;
  hasMoreResults?: boolean;
  total?: number;
  totalFilterCount?: number;
}

interface RawJqlFieldPage {
  issues?: Array<{ fields?: Record<string, unknown> }>;
  nextPageToken?: string;
  isLast?: boolean;
}

const ASSET_FETCH_CONCURRENCY = 4;

export function detectCustomFieldKind(schema?: {
  type?: string;
  items?: string;
  custom?: string;
}): CustomFieldKind {
  const custom = schema?.custom ?? '';
  const type = schema?.type ?? '';
  const items = schema?.items ?? '';

  if (custom.includes(':cmdb-object-cftype') || custom.includes('insight') || type === 'insight') {
    return 'assets';
  }
  if (type === 'user' || (type === 'array' && items === 'user')) {
    return 'user';
  }
  if (type === 'date' || type === 'datetime') {
    return 'date';
  }
  if (type === 'number') {
    return 'number';
  }
  if (type === 'option' || type === 'option-with-child') {
    return 'select';
  }
  if (type === 'array' && (items === 'option' || items === 'string' || items === 'group')) {
    return 'multiselect';
  }
  if (type === 'string') {
    return 'text';
  }
  return 'other';
}

function inferKindFromRuntimeValue(value: unknown): CustomFieldKind {
  if (value == null) return 'other';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?/.test(value)) {
      return 'date';
    }
    return 'text';
  }
  if (Array.isArray(value)) {
    const first = value.find((item) => item != null);
    if (!first) return 'other';
    if (typeof first === 'object') {
      const obj = first as Record<string, unknown>;
      if (typeof obj.objectId === 'string') return 'assets';
      if (typeof obj.accountId === 'string') return 'user';
      if (typeof obj.value === 'string' || typeof obj.name === 'string') return 'multiselect';
    }
    if (typeof first === 'string') return 'multiselect';
    return 'other';
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (isAdfDoc(value)) return 'text';
    if (typeof obj.objectId === 'string') return 'assets';
    if (typeof obj.accountId === 'string') return 'user';
    if (typeof obj.value === 'string') return 'select';
  }
  return 'other';
}

/**
 * Discovers custom fields visible to the authenticated user via GET /rest/api/3/field.
 * Does not require Jira admin permissions.
 */
export async function discoverCustomFields(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<DiscoveredCustomField[]> {
  const raw = await atlassianFetch<RawJiraField[]>({
    site,
    credentials,
    path: '/rest/api/3/field',
    method: 'GET',
    fetchImpl,
  });

  if (!Array.isArray(raw)) {
    return [];
  }

  const seen = new Set<string>();
  const fields: DiscoveredCustomField[] = [];
  for (const entry of raw) {
    const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
    const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
    if (!isValidCustomFieldId(id) || !name || seen.has(id)) {
      continue;
    }
    seen.add(id);
    const kind = detectCustomFieldKind(entry.schema);
    fields.push({
      id,
      name,
      kind,
      ...(entry.schema?.custom ? { schemaCustom: entry.schema.custom } : {}),
    });
  }

  fields.sort(
    (a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      a.id.localeCompare(b.id),
  );

  return fields;
}

/**
 * Inspects a single sample issue (e.g. SUP-123) via ?expand=names to discover
 * custom fields present on that ticket. Useful for non-admins or sites with many fields.
 */
export async function discoverCustomFieldsFromIssue(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<DiscoveredCustomField[]> {
  const validKey = assertValidIssueKey(issueKey);
  const raw = await atlassianFetch<RawIssueWithNames>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}?expand=names`,
    method: 'GET',
    fetchImpl,
  });

  const names = raw?.names ?? {};
  const rawFields = raw?.fields ?? {};
  const result: DiscoveredCustomField[] = [];

  for (const [id, rawName] of Object.entries(names)) {
    if (!isValidCustomFieldId(id)) continue;
    const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : id;
    const val = rawFields[id];
    const hasValue =
      val !== null &&
      val !== undefined &&
      val !== '' &&
      !(Array.isArray(val) && val.length === 0);
    result.push({
      id,
      name,
      kind: inferKindFromRuntimeValue(val),
      hasValue,
    });
  }

  result.sort((a, b) => {
    if (Boolean(a.hasValue) !== Boolean(b.hasValue)) {
      return a.hasValue ? -1 : 1;
    }
    return (
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      a.id.localeCompare(b.id)
    );
  });

  return result;
}

function extractAssetRefFromObject(obj: Record<string, unknown>): AssetObjectRef | null {
  const rawObjectId =
    typeof obj.objectId === 'string'
      ? obj.objectId.trim()
      : typeof obj.objectId === 'number' && Number.isFinite(obj.objectId)
        ? String(obj.objectId)
        : '';

  let workspaceId =
    typeof obj.workspaceId === 'string' && obj.workspaceId.trim()
      ? obj.workspaceId.trim()
      : undefined;

  let objectId = rawObjectId ? normalizeAssetObjectId(rawObjectId) : '';

  if (typeof obj.id === 'string' && obj.id.includes(':')) {
    const colonIdx = obj.id.lastIndexOf(':');
    const prefix = obj.id.slice(0, colonIdx).trim();
    const suffix = obj.id.slice(colonIdx + 1).trim();
    if (!workspaceId && prefix) {
      workspaceId = prefix;
    }
    if (!objectId && suffix) {
      objectId = normalizeAssetObjectId(suffix);
    }
  }

  if (!objectId) return null;
  return { objectId, ...(workspaceId ? { workspaceId } : {}) };
}

function collectAssetRefsFromValue(value: unknown, into: Map<string, AssetObjectRef>): void {
  if (value == null) return;
  if (Array.isArray(value)) {
    for (const item of value) {
      collectAssetRefsFromValue(item, into);
    }
    return;
  }
  if (typeof value === 'object') {
    const ref = extractAssetRefFromObject(value as Record<string, unknown>);
    if (ref) {
      const existing = into.get(ref.objectId);
      if (!existing || (!existing.workspaceId && ref.workspaceId)) {
        into.set(ref.objectId, ref);
      }
    }
  }
}

export function extractAssetRefsFromFields(
  rawFieldsList: readonly (Record<string, unknown> | undefined)[],
  fieldIds: readonly string[],
): AssetObjectRef[] {
  const refs = new Map<string, AssetObjectRef>();
  for (const rawFields of rawFieldsList) {
    if (!rawFields) continue;
    for (const fieldId of fieldIds) {
      if (fieldId in rawFields) {
        collectAssetRefsFromValue(rawFields[fieldId], refs);
      }
    }
  }
  return Array.from(refs.values());
}

export async function fetchAssetsWorkspaceId(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<string | null> {
  try {
    const raw = await atlassianFetch<RawAssetsWorkspaceResponse>({
      site,
      credentials,
      path: '/rest/servicedeskapi/assets/workspace',
      method: 'GET',
      headers: { 'X-ExperimentalApi': 'opt-in', 'X-Atlassian-Token': 'no-check' },
      fetchImpl,
    });
    const wsId = raw?.values?.find((v) => typeof v?.workspaceId === 'string' && v.workspaceId.trim())
      ?.workspaceId;
    return wsId ? wsId.trim() : null;
  } catch {
    return null;
  }
}

export interface ResolveAssetLabelsOptions {
  credentials?: ApiTokenCredentials;
  fetchImpl?: typeof fetch;
  cachedWorkspaceId?: string | null;
}

export interface ResolveAssetLabelsResult {
  resolved: Record<string, string>;
  workspaceId: string | null;
  forbidden: boolean;
}

/**
 * Resolves human-readable labels for Assets (CMDB) objects not already in `existingLabels`.
 * Fails open / degrades gracefully if the user lacks Assets read access (403/404).
 */
export async function resolveAssetObjectLabels(
  site: SiteConfig,
  refs: readonly AssetObjectRef[],
  existingLabels: Record<string, string>,
  options?: ResolveAssetLabelsOptions,
): Promise<ResolveAssetLabelsResult> {
  const missing = refs.filter((ref) => {
    const key = normalizeAssetObjectId(ref.objectId);
    return Boolean(key) && !existingLabels[key];
  });

  let workspaceId =
    refs.find((r) => r.workspaceId)?.workspaceId ?? options?.cachedWorkspaceId ?? null;

  if (missing.length === 0) {
    return { resolved: {}, workspaceId, forbidden: false };
  }

  const needsWorkspaceLookup = missing.some((ref) => !ref.workspaceId);
  if (needsWorkspaceLookup && !workspaceId) {
    workspaceId = await fetchAssetsWorkspaceId(site, options?.credentials, options?.fetchImpl);
  }

  const resolved: Record<string, string> = {};
  let blockedByAuth = false;
  let forbidden = false;
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    while (nextIndex < missing.length && !blockedByAuth) {
      const current = missing[nextIndex];
      nextIndex += 1;
      const wsId = current.workspaceId ?? workspaceId;
      if (!isValidAssetSegment(wsId)) continue;

      const objectId = normalizeAssetObjectId(current.objectId);
      if (!isValidAssetSegment(objectId)) continue;

      try {
        const path = `/gateway/api/jsm/assets/workspace/${encodeURIComponent(wsId)}/v1/object/${encodeURIComponent(objectId)}`;
        const raw = await atlassianFetch<RawAssetObjectResponse>({
          site,
          credentials: options?.credentials,
          path,
          method: 'GET',
          headers: { 'X-ExperimentalApi': 'opt-in', 'X-Atlassian-Token': 'no-check' },
          fetchImpl: options?.fetchImpl,
        });
        const label =
          (typeof raw?.label === 'string' && raw.label.trim()) ||
          (typeof raw?.name === 'string' && raw.name.trim()) ||
          (typeof raw?.objectKey === 'string' && raw.objectKey.trim()) ||
          '';
        if (label) {
          resolved[objectId] = label;
        }
      } catch (err) {
        console.warn(`[Q Brief] Assets object ${objectId} lookup failed:`, err);
        if (err instanceof ApiError && err.code === 'FORBIDDEN') {
          forbidden = true;
          blockedByAuth = true;
        } else if (
          err instanceof ApiError &&
          (err.code === 'SESSION_EXPIRED' || err.code === 'RATE_LIMITED')
        ) {
          blockedByAuth = true;
        }
      }
    }
  };

  const concurrency = Math.min(ASSET_FETCH_CONCURRENCY, missing.length);
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return { resolved, workspaceId, forbidden };
}

export interface SyncAssetsResult {
  resolved: Record<string, string>;
  fieldAssetIds: Record<string, string[]>;
  workspaceId: string | null;
  forbidden: boolean;
  scannedFields: number;
}

const SAFE_ASSET_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

function isValidAssetSegment(value: string | null | undefined): value is string {
  return typeof value === 'string' && SAFE_ASSET_SEGMENT_RE.test(value);
}

async function fetchAssetsGateway<T>(
  site: SiteConfig,
  path: string,
  method: 'GET' | 'POST',
  body: unknown,
  options?: { credentials?: ApiTokenCredentials; fetchImpl?: typeof fetch },
): Promise<T> {
  const headers = { 'X-ExperimentalApi': 'opt-in', 'X-Atlassian-Token': 'no-check' };
  return atlassianFetch<T>({
    site,
    credentials: options?.credentials,
    path,
    method,
    ...(body !== undefined ? { body } : {}),
    headers,
    fetchImpl: options?.fetchImpl,
  });
}

/**
 * Bulk-syncs Assets labels and per-field object catalogs for configured Assets custom fields.
 * Intended for admins / Assets-permitted accounts to build a complete shareable JSON pack.
 */
export async function syncAssetsForFields(
  site: SiteConfig,
  fieldIds: readonly string[],
  existingLabels: Record<string, string>,
  options?: ResolveAssetLabelsOptions,
): Promise<SyncAssetsResult> {
  const validFieldIds = fieldIds.filter((id) => isValidCustomFieldId(id));
  const resolved: Record<string, string> = {};
  const fieldAssetIds: Record<string, string[]> = {};
  let workspaceId: string | null = options?.cachedWorkspaceId ?? null;
  let forbidden = false;

  for (const fieldId of validFieldIds) {
    const cfNum = fieldId.replace('customfield_', '');
    const fieldRefsMap = new Map<string, AssetObjectRef>();

    // Step 1: Collect used objects from up to 4 pages (400 recent issues) via JQL
    let nextPageToken: string | undefined;
    for (let page = 0; page < 4; page += 1) {
      try {
        const jqlBody: Record<string, unknown> = {
          jql: `cf[${cfNum}] is not EMPTY ORDER BY updated DESC`,
          fields: [fieldId],
          maxResults: 100,
        };
        if (nextPageToken) {
          jqlBody.nextPageToken = nextPageToken;
        }
        const res = await atlassianFetch<RawJqlFieldPage>({
          site,
          credentials: options?.credentials,
          path: '/rest/api/3/search/jql',
          method: 'POST',
          body: jqlBody,
          fetchImpl: options?.fetchImpl,
        });
        const refs = extractAssetRefsFromFields(
          (res.issues ?? []).map((i) => i.fields),
          [fieldId],
        );
        for (const ref of refs) {
          fieldRefsMap.set(ref.objectId, ref);
          if (!workspaceId && ref.workspaceId) {
            workspaceId = ref.workspaceId;
          }
        }
        if (res.isLast || !res.nextPageToken) break;
        nextPageToken = res.nextPageToken;
      } catch (err) {
        console.warn(`[Q Brief] JQL scan for ${fieldId} failed:`, err);
        break;
      }
    }

    const fieldRefs = Array.from(fieldRefsMap.values());
    if (fieldRefs.length === 0) continue;

    if (!workspaceId) {
      workspaceId = await fetchAssetsWorkspaceId(site, options?.credentials, options?.fetchImpl);
    }

    const wsId = fieldRefs.find((r) => r.workspaceId)?.workspaceId ?? workspaceId;
    const fieldIdsSet = new Set<string>(fieldRefs.map((r) => r.objectId));
    let syncedViaAql = false;

    // Step 2: Try reading objectType.id from a sample object and fetching the full type via AQL
    if (isValidAssetSegment(wsId) && !forbidden) {
      const sampleId = fieldRefs[0].objectId;
      let objectTypeId: string | number | undefined;
      if (!isValidAssetSegment(sampleId)) continue;
      try {
        const sample = await fetchAssetsGateway<RawAssetObjectResponse>(
          site,
          `/gateway/api/jsm/assets/workspace/${encodeURIComponent(wsId)}/v1/object/${encodeURIComponent(sampleId)}`,
          'GET',
          undefined,
          options,
        );
        const sampleLabel =
          (typeof sample?.label === 'string' && sample.label.trim()) ||
          (typeof sample?.name === 'string' && sample.name.trim()) ||
          '';
        if (sampleLabel) {
          resolved[sampleId] = sampleLabel;
        }
        objectTypeId = sample?.objectType?.id;
      } catch (err) {
        if (err instanceof ApiError && err.code === 'FORBIDDEN') {
          forbidden = true;
        }
        console.warn(`[Q Brief] Sample Assets GET for ${fieldId} failed:`, err);
      }

      // Try GET /v1/aql/objects first (GET avoids Atlassian's POST Origin/XSRF check from
      // extension service workers), then POST /v1/object/aql, then fall back to individual GETs.
      if (!forbidden && objectTypeId !== undefined && /^\d+$/.test(String(objectTypeId))) {
        const typeIdStr = String(objectTypeId);
        const qlQuery = `objectTypeId = ${typeIdStr}`;

        // 2a. GET /v1/aql/objects (paginated, up to 10 pages = 1000 objects per field)
        try {
          for (let page = 1; page <= 10; page += 1) {
            const aqlRes = await fetchAssetsGateway<RawAqlSearchResponse>(
              site,
              `/gateway/api/jsm/assets/workspace/${encodeURIComponent(wsId)}/v1/aql/objects?qlQuery=${encodeURIComponent(qlQuery)}&page=${page}&resultPerPage=100&includeAttributes=false`,
              'GET',
              undefined,
              options,
            );
            const entries = Array.isArray(aqlRes?.objectEntries)
              ? aqlRes.objectEntries
              : Array.isArray(aqlRes?.values)
                ? aqlRes.values
                : [];
            for (const obj of entries) {
              const objId =
                obj?.id !== undefined ? normalizeAssetObjectId(String(obj.id)) : '';
              const label =
                (typeof obj?.label === 'string' && obj.label.trim()) ||
                (typeof obj?.name === 'string' && obj.name.trim()) ||
                (typeof obj?.objectKey === 'string' && obj.objectKey.trim()) ||
                '';
              if (objId && label) {
                resolved[objId] = label;
                fieldIdsSet.add(objId);
              }
            }
            syncedViaAql = true;
            if (aqlRes?.hasMoreResults === false || aqlRes?.isLast === true || entries.length < 100) {
              break;
            }
          }
        } catch (err) {
          console.warn(`[Q Brief] GET /v1/aql/objects for ${fieldId} unavailable, trying POST AQL:`, err);
        }

        // 2b. POST /v1/object/aql (if GET /v1/aql/objects wasn't available)
        if (!syncedViaAql) {
          try {
            for (let page = 0; page < 10; page += 1) {
              const startAt = page * 100;
              const aqlRes = await fetchAssetsGateway<RawAqlSearchResponse>(
                site,
                `/gateway/api/jsm/assets/workspace/${encodeURIComponent(wsId)}/v1/object/aql?startAt=${startAt}&maxResults=100&includeAttributes=false`,
                'POST',
                { qlQuery },
                options,
              );
              const values = Array.isArray(aqlRes?.values) ? aqlRes.values : [];
              for (const obj of values) {
                const objId =
                  obj?.id !== undefined ? normalizeAssetObjectId(String(obj.id)) : '';
                const label =
                  (typeof obj?.label === 'string' && obj.label.trim()) ||
                  (typeof obj?.name === 'string' && obj.name.trim()) ||
                  (typeof obj?.objectKey === 'string' && obj.objectKey.trim()) ||
                  '';
                if (objId && label) {
                  resolved[objId] = label;
                  fieldIdsSet.add(objId);
                }
              }
              syncedViaAql = true;
              if (aqlRes?.isLast !== false || values.length < 100) break;
            }
          } catch (err) {
            console.warn(`[Q Brief] AQL POST for ${fieldId} unavailable from worker, falling back to GET:`, err);
          }
        }
      }
    }

    // Step 3: Fallback — resolve all JQL-discovered objectIds individually
    if (!syncedViaAql && !forbidden) {
      const mergedKnown = { ...existingLabels, ...resolved };
      const lookup = await resolveAssetObjectLabels(site, fieldRefs, mergedKnown, {
        ...options,
        cachedWorkspaceId: wsId,
      });
      Object.assign(resolved, lookup.resolved);
      if (lookup.workspaceId && !workspaceId) {
        workspaceId = lookup.workspaceId;
      }
      if (lookup.forbidden) {
        forbidden = true;
      }
    }

    if (fieldIdsSet.size > 0) {
      fieldAssetIds[fieldId] = Array.from(fieldIdsSet);
    }
  }

  return {
    resolved,
    fieldAssetIds,
    workspaceId,
    forbidden,
    scannedFields: validFieldIds.length,
  };
}

export function buildAssetsFieldPayload(
  objectIds: readonly string[],
  workspaceId: string,
): Array<{ workspaceId: string; id: string; objectId: string }> {
  const wsId = workspaceId.trim();
  if (!wsId) return [];
  return objectIds
    .map((id) => normalizeAssetObjectId(id))
    .filter(Boolean)
    .map((objectId) => ({
      workspaceId: wsId,
      id: `${wsId}:${objectId}`,
      objectId,
    }));
}

/**
 * Updates a single custom field on a Jira issue via PUT /rest/api/3/issue/{key}.
 */
export async function updateIssueCustomField(
  site: SiteConfig,
  issueKey: string,
  fieldId: string,
  value: unknown,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const validKey = assertValidIssueKey(issueKey);
  if (!isValidCustomFieldId(fieldId)) {
    throw new ApiError('VALIDATION_ERROR', `Invalid custom field ID "${fieldId}".`);
  }
  await atlassianFetch<void>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}?notifyUsers=false`,
    method: 'PUT',
    body: {
      fields: {
        [fieldId]: value,
      },
    },
    fetchImpl,
  });
}

function formatSingleValue(value: unknown, assetLabels: Record<string, string>): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value
      .map((item) => formatSingleValue(item, assetLabels))
      .filter(Boolean)
      .join(', ');
  }
  if (typeof value !== 'object') return '';

  if (isAdfDoc(value)) {
    return adfToEditableText(value).text.trim();
  }

  const obj = value as Record<string, unknown>;
  const assetRef = extractAssetRefFromObject(obj);
  if (assetRef) {
    const knownLabel = assetLabels[assetRef.objectId];
    if (knownLabel) return knownLabel;
    if (typeof obj.label === 'string' && obj.label.trim()) return obj.label.trim();
    if (typeof obj.name === 'string' && obj.name.trim()) return obj.name.trim();
    if (typeof obj.objectKey === 'string' && obj.objectKey.trim()) return obj.objectKey.trim();
    return `#${assetRef.objectId}`;
  }

  const own = [obj.value, obj.displayName, obj.name, obj.emailAddress, obj.key].find(
    (v): v is string | number =>
      (typeof v === 'string' && v.trim().length > 0) || typeof v === 'number',
  );
  if (own === undefined) {
    return '';
  }

  const child = obj.child ? formatSingleValue(obj.child, assetLabels) : '';
  return child ? `${String(own).trim()} › ${child}` : String(own).trim();
}

export function normalizeCustomFieldValue(
  config: CustomFieldConfig,
  rawValue: unknown,
  assetLabels: Record<string, string>,
): IssueCustomFieldValue | null {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return null;
  }

  if (isAdfDoc(rawValue)) {
    const text = adfToEditableText(rawValue).text.trim();
    if (!text) return null;
    return {
      id: config.id,
      label: config.label,
      kind: config.kind,
      text,
      adf: rawValue,
    };
  }

  if (Array.isArray(rawValue)) {
    const items = rawValue
      .map((item) => formatSingleValue(item, assetLabels))
      .filter((s) => s.length > 0);
    if (items.length === 0) return null;
    const assetObjectIds = rawValue
      .map((item) =>
        item && typeof item === 'object'
          ? extractAssetRefFromObject(item as Record<string, unknown>)?.objectId
          : undefined,
      )
      .filter((id): id is string => Boolean(id));
    return {
      id: config.id,
      label: config.label,
      kind: config.kind,
      text: items.join(', '),
      items,
      ...(assetObjectIds.length > 0 ? { assetObjectIds } : {}),
    };
  }

  const text = formatSingleValue(rawValue, assetLabels);
  if (!text) return null;
  const singleAssetId =
    rawValue && typeof rawValue === 'object'
      ? extractAssetRefFromObject(rawValue as Record<string, unknown>)?.objectId
      : undefined;

  return {
    id: config.id,
    label: config.label,
    kind: config.kind,
    text,
    ...(singleAssetId ? { assetObjectIds: [singleAssetId] } : {}),
  };
}

export function extractIssueCustomFields(
  rawFields: Record<string, unknown> | undefined,
  configs: readonly CustomFieldConfig[],
  assetLabels: Record<string, string>,
): IssueCustomFieldValue[] {
  if (!rawFields || configs.length === 0) return [];
  const result: IssueCustomFieldValue[] = [];
  for (const config of configs) {
    if (!config.enabled) continue;
    const normalized = normalizeCustomFieldValue(config, rawFields[config.id], assetLabels);
    if (normalized) {
      result.push(normalized);
    }
  }
  return result;
}

export function extractSummaryCustomFields(
  rawFields: Record<string, unknown> | undefined,
  configs: readonly CustomFieldConfig[],
  assetLabels: Record<string, string>,
): IssueSummaryCustomField[] {
  if (!rawFields || configs.length === 0) return [];
  const result: IssueSummaryCustomField[] = [];
  for (const config of configs) {
    if (!config.enabled || !config.showInList) continue;
    const normalized = normalizeCustomFieldValue(config, rawFields[config.id], assetLabels);
    if (normalized) {
      result.push({
        id: normalized.id,
        label: normalized.label,
        text: normalized.text,
      });
    }
  }
  return result;
}
