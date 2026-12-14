import { textToAdf, type AdfMentionRef } from '../adf/builder.ts';
import { isAdfDoc, type AdfDoc } from '../adf/types.ts';
import type {
  ApiTokenCredentials,
  CustomFieldConfig,
  IssueSummary,
  SiteConfig,
} from '../storage/schema.ts';
import {
  ApiError,
  assertValidIssueKey,
  assertValidPathSegment,
  atlassianFetch,
} from './client.ts';
import { extractAssetRefsFromFields, resolveAssetObjectLabels } from './customFields.ts';
import { normalizeIssue, type IssueComment, type MentionUser, type RawJiraIssue } from './jira.ts';

export interface JsmServiceDesk {
  id: string;
  projectId: string;
  projectName: string;
  projectKey: string;
}

export interface JsmQueueInfo {
  id: string;
  name: string;
  jql: string;
  issueCount: number;
  serviceDeskId: string;
  serviceDeskName: string;
}

export interface JsmDiscoveryResult {
  available: boolean;
  serviceDesks: Array<JsmServiceDesk & { queues: JsmQueueInfo[] }>;
}

export interface SlaMetric {
  id: string;
  name: string;
  breached: boolean;
  paused: boolean;
  completed: boolean;
  remainingMillis?: number;
  friendlyRemaining?: string;
}

interface RawServiceDesk {
  id?: string | number;
  projectId?: string | number;
  projectName?: string;
  projectKey?: string;
}

interface RawPaginatedResponse<T> {
  size?: number;
  start?: number;
  limit?: number;
  isLastPage?: boolean;
  total?: number;
  values?: T[];
}

interface RawJsmQueue {
  id?: string | number;
  name?: string;
  jql?: string;
  issueCount?: number;
}

interface RawSlaDuration {
  millis?: number;
  friendly?: string;
}

interface RawSlaCycle {
  breached?: boolean;
  paused?: boolean;
  remainingTime?: RawSlaDuration;
}

interface RawSlaValue {
  id?: string | number;
  name?: string;
  ongoingCycle?: RawSlaCycle;
  completedCycles?: RawSlaCycle[];
}

interface RawSlaResponse {
  values?: RawSlaValue[];
}

interface RawJsmDate {
  iso8601?: string;
  jira?: string;
}

interface RawJsmCommentAuthor {
  accountId?: string;
  displayName?: string;
  avatarUrls?: Record<string, string>;
  _links?: {
    avatarUrls?: Record<string, string>;
  };
}

interface RawJsmComment {
  id?: string | number;
  body?: unknown;
  public?: boolean;
  jsdPublic?: boolean;
  author?: RawJsmCommentAuthor;
  created?: string | RawJsmDate;
  updated?: string | RawJsmDate;
}

function pickJsmAvatarUrl(author?: RawJsmCommentAuthor): string | undefined {
  const urls = author?.avatarUrls ?? author?._links?.avatarUrls;
  if (!urls) {
    return undefined;
  }
  return urls['48x48'] ?? urls['32x32'] ?? urls['24x24'] ?? urls['16x16'];
}

function extractJsmTimestamp(value?: string | RawJsmDate): string {
  if (typeof value === 'string') {
    return value;
  }
  return value?.iso8601 ?? value?.jira ?? '';
}

function isJsmUnavailableError(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'FORBIDDEN' || error.status === 404);
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await mapper(items[current]);
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

const JSM_DISCOVERY_PAGE_SIZE = 50;
const JSM_DISCOVERY_MAX_PAGES = 10;
const JSM_ENRICH_CHUNK_SIZE = 50;

export async function listServiceDesks(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<{ available: boolean; serviceDesks: JsmServiceDesk[] }> {
  try {
    const seenIds = new Set<string>();
    const serviceDesks: JsmServiceDesk[] = [];
    let start = 0;

    for (let page = 0; page < JSM_DISCOVERY_MAX_PAGES; page += 1) {
      const raw = await atlassianFetch<RawPaginatedResponse<RawServiceDesk>>({
        site,
        credentials,
        path: `/rest/servicedeskapi/servicedesk?start=${start}&limit=${JSM_DISCOVERY_PAGE_SIZE}`,
        method: 'GET',
        fetchImpl,
      });

      const values = Array.isArray(raw.values) ? raw.values : [];
      for (const sd of values) {
        const id = String(sd.id ?? '');
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        serviceDesks.push({
          id,
          projectId: String(sd.projectId ?? ''),
          projectName: sd.projectName ?? '',
          projectKey: sd.projectKey ?? '',
        });
      }

      if (raw.isLastPage !== false || values.length === 0) {
        break;
      }
      start += values.length;
    }

    return { available: true, serviceDesks };
  } catch (error) {
    if (isJsmUnavailableError(error)) {
      return { available: false, serviceDesks: [] };
    }
    throw error;
  }
}

export async function listJsmQueues(
  site: SiteConfig,
  serviceDeskId: string,
  serviceDeskName: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<JsmQueueInfo[]> {
  const validDeskId = assertValidPathSegment(serviceDeskId, 'service desk ID');
  const seenIds = new Set<string>();
  const queues: JsmQueueInfo[] = [];
  let start = 0;

  for (let page = 0; page < JSM_DISCOVERY_MAX_PAGES; page += 1) {
    const raw = await atlassianFetch<RawPaginatedResponse<RawJsmQueue>>({
      site,
      credentials,
      path: `/rest/servicedeskapi/servicedesk/${encodeURIComponent(validDeskId)}/queue?includeCount=true&start=${start}&limit=${JSM_DISCOVERY_PAGE_SIZE}`,
      method: 'GET',
      fetchImpl,
    });

    const values = Array.isArray(raw.values) ? raw.values : [];
    for (const q of values) {
      const id = String(q.id ?? '');
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      queues.push({
        id,
        name: q.name ?? '',
        jql: q.jql ?? '',
        issueCount: typeof q.issueCount === 'number' ? q.issueCount : 0,
        serviceDeskId,
        serviceDeskName,
      });
    }

    if (raw.isLastPage !== false || values.length === 0) {
      break;
    }
    start += values.length;
  }

  return queues;
}

export async function discoverJsmQueues(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<JsmDiscoveryResult> {
  const { available, serviceDesks } = await listServiceDesks(site, credentials, fetchImpl);
  if (!available) {
    return { available: false, serviceDesks: [] };
  }

  const enriched = await mapWithConcurrency(serviceDesks, 2, async (desk) => {
    try {
      const queues = await listJsmQueues(
        site,
        desk.id,
        desk.projectName || desk.projectKey,
        credentials,
        fetchImpl,
      );
      return { ...desk, queues };
    } catch (error) {
      if (isJsmUnavailableError(error)) {
        return { ...desk, queues: [] };
      }
      throw error;
    }
  });

  return {
    available: true,
    serviceDesks: enriched,
  };
}

export interface FetchJsmQueueIssuesOptions {
  start?: number;
  limit?: number;
  credentials?: ApiTokenCredentials;
  fetchImpl?: typeof fetch;
  customFields?: readonly CustomFieldConfig[];
  assetLabels?: Record<string, string>;
  cachedWorkspaceId?: string | null;
  onResolvedAssets?: (resolved: Record<string, string>, workspaceId: string | null) => void;
}

export interface FetchJsmQueueIssuesResult {
  issues: IssueSummary[];
  totalCount: number;
  isLastPage: boolean;
}

export async function fetchJsmQueueIssues(
  site: SiteConfig,
  serviceDeskId: string,
  queueId: string,
  options?: FetchJsmQueueIssuesOptions,
): Promise<FetchJsmQueueIssuesResult> {
  const validDeskId = assertValidPathSegment(serviceDeskId, 'service desk ID');
  const validQueueId = assertValidPathSegment(queueId, 'JSM queue ID');
  const start = options?.start ?? 0;
  const limit = options?.limit ?? 50;

  const raw = await atlassianFetch<RawPaginatedResponse<RawJiraIssue>>({
    site,
    credentials: options?.credentials,
    path: `/rest/servicedeskapi/servicedesk/${encodeURIComponent(validDeskId)}/queue/${encodeURIComponent(validQueueId)}/issue?start=${start}&limit=${limit}`,
    method: 'GET',
    fetchImpl: options?.fetchImpl,
  });

  const rawValues = raw.values ?? [];
  const listCustomFields = (options?.customFields ?? []).filter((f) => f.enabled && f.showInList);
  let effectiveAssetLabels = options?.assetLabels ?? {};

  if (listCustomFields.length > 0 && rawValues.length > 0) {
    const assetRefs = extractAssetRefsFromFields(
      rawValues.map((i) => i.fields),
      listCustomFields.map((f) => f.id),
    );
    if (assetRefs.length > 0) {
      const { resolved, workspaceId } = await resolveAssetObjectLabels(
        site,
        assetRefs,
        effectiveAssetLabels,
        {
          credentials: options?.credentials,
          fetchImpl: options?.fetchImpl,
          cachedWorkspaceId: options?.cachedWorkspaceId,
        },
      );
      if (Object.keys(resolved).length > 0) {
        effectiveAssetLabels = { ...effectiveAssetLabels, ...resolved };
        options?.onResolvedAssets?.(resolved, workspaceId);
      } else if (workspaceId && workspaceId !== options?.cachedWorkspaceId) {
        options?.onResolvedAssets?.({}, workspaceId);
      }
    }
  }

  const issues: IssueSummary[] = rawValues.map((issue) => ({
    ...normalizeIssue(issue, {
      customFields: listCustomFields,
      assetLabels: effectiveAssetLabels,
    }),
    isJsmRequest: true,
  }));

  // JSM queue responses only include fields configured as queue columns, so
  // `issuetype` (or its iconUrl) may be omitted. Batch-enrich missing ones via
  // `/rest/api/3/search/jql` so the list displays the real Jira type icons.
  const keysMissingType = issues
    .filter((issue) => !issue.issueType.iconUrl && /^[A-Z][A-Z0-9_]+-\d+$/i.test(issue.key))
    .map((issue) => issue.key);

  if (keysMissingType.length > 0) {
    try {
      const typeByKey = new Map<string, { name: string; iconUrl?: string }>();
      for (let i = 0; i < keysMissingType.length; i += JSM_ENRICH_CHUNK_SIZE) {
        const chunk = keysMissingType.slice(i, i + JSM_ENRICH_CHUNK_SIZE);
        const enriched = await atlassianFetch<{ issues?: RawJiraIssue[] }>({
          site,
          credentials: options?.credentials,
          path: '/rest/api/3/search/jql',
          method: 'POST',
          body: {
            jql: `key in (${chunk.join(', ')})`,
            maxResults: chunk.length,
            fields: ['issuetype'],
          },
          fetchImpl: options?.fetchImpl,
        });

        for (const item of enriched.issues ?? []) {
          const it = item.fields?.issuetype;
          if (item.key && (it?.name || it?.iconUrl)) {
            const resolvedIconUrl =
              it.iconUrl && it.iconUrl.startsWith('/')
                ? `${site.baseUrl.replace(/\/+$/, '')}${it.iconUrl}`
                : it.iconUrl;
            typeByKey.set(item.key, {
              name: it.name ?? 'Issue',
              ...(resolvedIconUrl ? { iconUrl: resolvedIconUrl } : {}),
            });
          }
        }
      }

      if (typeByKey.size > 0) {
        for (const issue of issues) {
          const found = typeByKey.get(issue.key);
          if (found) {
            issue.issueType = found;
          }
        }
      }
    } catch {
      // Non-fatal: keep queue-provided issueType fallback if enrichment fails
    }
  }

  const isLastPage = raw.isLastPage ?? true;
  const totalCount =
    typeof raw.total === 'number'
      ? raw.total
      : typeof raw.size === 'number'
        ? start + raw.size
        : start + issues.length;

  return {
    issues,
    totalCount,
    isLastPage,
  };
}

function mapSlaCycle(
  id: string,
  name: string,
  cycle: RawSlaCycle,
  completed: boolean,
): SlaMetric {
  const remainingMillis =
    typeof cycle.remainingTime?.millis === 'number' ? cycle.remainingTime.millis : undefined;
  const friendlyRemaining =
    typeof cycle.remainingTime?.friendly === 'string' ? cycle.remainingTime.friendly : undefined;

  return {
    id,
    name,
    breached: Boolean(cycle.breached),
    paused: Boolean(cycle.paused),
    completed,
    ...(remainingMillis !== undefined ? { remainingMillis } : {}),
    ...(friendlyRemaining !== undefined ? { friendlyRemaining } : {}),
  };
}

export interface RequestSlaResult {
  isJsmRequest: boolean;
  slas: SlaMetric[];
}

export async function getRequestSla(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<RequestSlaResult> {
  const validKey = assertValidIssueKey(issueKey);
  try {
    const raw = await atlassianFetch<RawSlaResponse>({
      site,
      credentials,
      path: `/rest/servicedeskapi/request/${encodeURIComponent(validKey)}/sla`,
      method: 'GET',
      fetchImpl,
    });

    const metrics: SlaMetric[] = [];
    for (const entry of raw.values ?? []) {
      const id = String(entry.id ?? '');
      const name = entry.name ?? '';

      if (entry.ongoingCycle) {
        metrics.push(mapSlaCycle(id, name, entry.ongoingCycle, false));
      } else if (Array.isArray(entry.completedCycles) && entry.completedCycles.length > 0) {
        const lastCompleted = entry.completedCycles[entry.completedCycles.length - 1];
        metrics.push(mapSlaCycle(id, name, lastCompleted, true));
      }
    }

    return { isJsmRequest: true, slas: metrics };
  } catch (error) {
    if (isJsmUnavailableError(error)) {
      return { isJsmRequest: false, slas: [] };
    }
    throw error;
  }
}

export async function addJsmComment(
  site: SiteConfig,
  issueKey: string,
  bodyText: string,
  isPublic: boolean,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
  mentions?: readonly AdfMentionRef[],
): Promise<IssueComment> {
  const validKey = assertValidIssueKey(issueKey);
  const adfBody = textToAdf(bodyText, mentions);
  const raw = await atlassianFetch<RawJsmComment>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/comment`,
    method: 'POST',
    body: {
      body: adfBody,
      properties: [
        {
          key: 'sd.public.comment',
          value: { internal: !isPublic },
        },
      ],
    },
    fetchImpl,
  });

  const authorAvatar = pickJsmAvatarUrl(raw.author);
  const created = extractJsmTimestamp(raw.created);
  const updated = extractJsmTimestamp(raw.updated) || created;
  const resolvedPublic =
    typeof raw.jsdPublic === 'boolean'
      ? raw.jsdPublic
      : typeof raw.public === 'boolean'
        ? raw.public
        : isPublic;
  const body: AdfDoc | string = isAdfDoc(raw.body)
    ? raw.body
    : typeof raw.body === 'string'
      ? raw.body
      : adfBody;

  return {
    id: String(raw.id ?? ''),
    author: {
      ...(raw.author?.accountId ? { accountId: raw.author.accountId } : {}),
      displayName: raw.author?.displayName ?? 'Unknown',
      ...(authorAvatar ? { avatarUrl: authorAvatar } : {}),
    },
    body,
    created,
    updated,
    isInternal: !resolvedPublic,
  };
}

export interface IssueApprovalApprover {
  accountId?: string;
  displayName: string;
  avatarUrl?: string;
  decision: 'approved' | 'declined' | 'pending';
}

export interface IssueApprovalEntry {
  id: string;
  name: string;
  finalDecision: 'approved' | 'declined' | 'pending';
  canAnswerApproval: boolean;
  created: string;
  completed?: string;
  approvers: IssueApprovalApprover[];
}

interface RawApprovalResponse {
  values?: RawApprovalEntry[];
}

interface RawApprovalEntry {
  id?: string | number;
  name?: string;
  finalDecision?: string;
  canAnswerApproval?: boolean;
  createdDate?: { iso8601?: string; epochMillis?: number } | string;
  completedDate?: { iso8601?: string; epochMillis?: number } | string;
  approvers?: Array<{
    approver?: RawJsmCommentAuthor;
    approverDecision?: string;
  }>;
}

function normalizeApprovalDecision(raw?: string): 'approved' | 'declined' | 'pending' {
  const lower = (raw ?? '').toLowerCase();
  if (lower === 'approved') return 'approved';
  if (lower === 'declined') return 'declined';
  return 'pending';
}

function mapRawApproval(entry: RawApprovalEntry, idx: number): IssueApprovalEntry {
  const created = extractJsmTimestamp(entry.createdDate);
  const completed = extractJsmTimestamp(entry.completedDate) || undefined;
  const approvers: IssueApprovalApprover[] = Array.isArray(entry.approvers)
    ? entry.approvers.map((ap) => {
        const avatarUrl = pickJsmAvatarUrl(ap.approver);
        return {
          ...(ap.approver?.accountId ? { accountId: ap.approver.accountId } : {}),
          displayName: ap.approver?.displayName ?? 'Approver',
          ...(avatarUrl ? { avatarUrl } : {}),
          decision: normalizeApprovalDecision(ap.approverDecision),
        };
      })
    : [];

  return {
    id: String(entry.id ?? `approval-${idx}`),
    name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : 'Approval',
    finalDecision: normalizeApprovalDecision(entry.finalDecision),
    canAnswerApproval: entry.canAnswerApproval === true,
    created,
    ...(completed ? { completed } : {}),
    approvers,
  };
}

export async function getIssueApprovals(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueApprovalEntry[]> {
  const validKey = assertValidIssueKey(issueKey);
  try {
    const raw = await atlassianFetch<RawApprovalResponse>({
      site,
      credentials,
      path: `/rest/servicedeskapi/request/${encodeURIComponent(validKey)}/approval?limit=50`,
      method: 'GET',
      fetchImpl,
    });
    const values = Array.isArray(raw?.values) ? raw.values : [];
    return values.map((entry, idx) => mapRawApproval(entry, idx));
  } catch (error) {
    if (isJsmUnavailableError(error)) {
      return [];
    }
    throw error;
  }
}

export async function answerIssueApproval(
  site: SiteConfig,
  issueKey: string,
  approvalId: string,
  decision: 'approve' | 'decline',
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueApprovalEntry> {
  const validKey = assertValidIssueKey(issueKey);
  const validApprovalId = assertValidPathSegment(approvalId, 'approval ID');
  const raw = await atlassianFetch<RawApprovalEntry>({
    site,
    credentials,
    path: `/rest/servicedeskapi/request/${encodeURIComponent(validKey)}/approval/${encodeURIComponent(validApprovalId)}`,
    method: 'POST',
    body: { decision },
    fetchImpl,
  });
  return mapRawApproval(raw, 0);
}

interface RawJsmRequestResponse {
  requestType?: {
    name?: string;
  };
}

export async function getJsmRequestType(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<string | undefined> {
  const validKey = assertValidIssueKey(issueKey);
  try {
    const raw = await atlassianFetch<RawJsmRequestResponse>({
      site,
      credentials,
      path: `/rest/servicedeskapi/request/${encodeURIComponent(validKey)}?expand=requestType`,
      method: 'GET',
      fetchImpl,
    });
    const name = raw?.requestType?.name;
    return typeof name === 'string' && name.trim() ? name.trim() : undefined;
  } catch (error) {
    if (isJsmUnavailableError(error)) {
      return undefined;
    }
    throw error;
  }
}

interface RawJsmParticipant {
  accountId?: string;
  displayName?: string;
  avatarUrls?: Record<string, string>;
  _links?: {
    avatarUrls?: Record<string, string>;
  };
}

function normalizeJsmParticipants(raw?: RawPaginatedResponse<RawJsmParticipant>): MentionUser[] {
  const values = Array.isArray(raw?.values) ? raw.values : [];
  const seen = new Set<string>();
  const participants: MentionUser[] = [];
  for (const entry of values) {
    if (!entry || typeof entry !== 'object') continue;
    const accountId = typeof entry.accountId === 'string' ? entry.accountId.trim() : '';
    const displayName = typeof entry.displayName === 'string' ? entry.displayName.trim() : '';
    if (!accountId || !displayName || seen.has(accountId)) continue;
    seen.add(accountId);
    const avatarUrl = pickJsmAvatarUrl(entry);
    participants.push({
      accountId,
      displayName,
      ...(avatarUrl ? { avatarUrl } : {}),
    });
  }
  return participants;
}

function sanitizeParticipantAccountIds(accountIds: string[]): string[] {
  if (!Array.isArray(accountIds)) {
    throw new ApiError('VALIDATION_ERROR', 'Participant accountIds must be an array.');
  }
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const id of accountIds) {
    if (typeof id !== 'string') continue;
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    clean.push(trimmed);
  }
  if (clean.length === 0) {
    throw new ApiError('VALIDATION_ERROR', 'At least one valid participant accountId is required.');
  }
  return clean;
}

export async function getRequestParticipants(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<MentionUser[]> {
  const validKey = assertValidIssueKey(issueKey);
  try {
    const raw = await atlassianFetch<RawPaginatedResponse<RawJsmParticipant>>({
      site,
      credentials,
      path: `/rest/servicedeskapi/request/${encodeURIComponent(validKey)}/participant?limit=50`,
      method: 'GET',
      fetchImpl,
    });
    return normalizeJsmParticipants(raw);
  } catch (error) {
    if (isJsmUnavailableError(error)) {
      return [];
    }
    throw error;
  }
}

export async function addRequestParticipants(
  site: SiteConfig,
  issueKey: string,
  accountIds: string[],
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<MentionUser[]> {
  const validKey = assertValidIssueKey(issueKey);
  const cleanIds = sanitizeParticipantAccountIds(accountIds);
  const raw = await atlassianFetch<RawPaginatedResponse<RawJsmParticipant>>({
    site,
    credentials,
    path: `/rest/servicedeskapi/request/${encodeURIComponent(validKey)}/participant`,
    method: 'POST',
    body: { accountIds: cleanIds },
    fetchImpl,
  });
  return normalizeJsmParticipants(raw);
}

export async function removeRequestParticipants(
  site: SiteConfig,
  issueKey: string,
  accountIds: string[],
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<MentionUser[]> {
  const validKey = assertValidIssueKey(issueKey);
  const cleanIds = sanitizeParticipantAccountIds(accountIds);
  const raw = await atlassianFetch<RawPaginatedResponse<RawJsmParticipant> | undefined>({
    site,
    credentials,
    path: `/rest/servicedeskapi/request/${encodeURIComponent(validKey)}/participant`,
    method: 'DELETE',
    body: { accountIds: cleanIds },
    fetchImpl,
  });
  return normalizeJsmParticipants(raw);
}
