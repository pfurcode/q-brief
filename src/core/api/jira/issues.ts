import { isAdfDoc, type AdfDoc } from '../../adf/types.ts';
import type { ApiTokenCredentials, CurrentUser, SiteConfig } from '../../storage/schema.ts';
import { assertValidIssueKey, atlassianFetch } from '../client.ts';
import {
  extractAssetRefsFromFields,
  extractIssueCustomFields,
  resolveAssetObjectLabels,
} from '../customFields.ts';
import {
  mergeLinkedIssueRef,
  normalizeIssue,
  normalizeJiraComment,
  normalizeJiraWorklog,
  normalizeLinkedIssueRef,
  normalizeTimeTracking,
  pickAvatarUrl,
  sanitizeHttpUrl,
} from './normalize.ts';
import {
  ISSUE_DETAIL_FIELDS,
  SEARCH_FIELDS,
  type GetIssueDetailOptions,
  type IssueAttachment,
  type IssueComment,
  type IssueDetail,
  type IssueHistoryEntry,
  type IssueHistoryItem,
  type IssueLinkEntry,
  type IssuePermissions,
  type IssueWatchers,
  type IssueWorklogEntry,
  type JiraFilter,
  type JiraPriority,
  type JiraSpace,
  type LinkedIssueRef,
  type RawApproximateCountResponse,
  type RawAttachment,
  type RawJiraIssueDetail,
  type RawJiraUser,
  type RawJiraWorklog,
  type RawMyPermissionsResponse,
  type RawSearchJqlResponse,
  type SearchJqlOptions,
  type SearchJqlResult,
} from './types.ts';

interface RawJiraFilter {
  id?: string | number;
  name?: string;
  jql?: string;
  description?: string;
}

interface RawPriority {
  id?: string | number;
  name?: string;
  iconUrl?: string;
}

interface RawJiraProject {
  id?: string | number;
  key?: string;
  name?: string;
  projectTypeKey?: string;
  avatarUrls?: Record<string, string>;
}

interface RawProjectSearchResponse {
  values?: RawJiraProject[];
  startAt?: number;
  maxResults?: number;
  total?: number;
  isLast?: boolean;
}

interface RawChangelogResponse {
  startAt?: number;
  maxResults?: number;
  total?: number;
  isLast?: boolean;
  values?: Array<{
    id?: string | number;
    author?: RawJiraUser;
    created?: string;
    items?: Array<{
      field?: string;
      fromString?: string | null;
      toString?: string | null;
    }>;
  }>;
}

interface RawWorklogResponse {
  startAt?: number;
  maxResults?: number;
  total?: number;
  worklogs?: RawJiraWorklog[];
}

interface RawCommentPageResponse {
  startAt?: number;
  maxResults?: number;
  total?: number;
  comments?: RawJiraIssueDetail['fields']['comment'] extends { comments?: infer C } ? C : never;
}

const SPACE_DISCOVERY_PAGE_SIZE = 100;
const SPACE_DISCOVERY_MAX_PAGES = 5;
const DETAIL_PAGINATION_PAGE_SIZE = 100;
const DETAIL_PAGINATION_MAX_PAGES = 10;

export async function getMyself(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<CurrentUser> {
  const raw = await atlassianFetch<RawJiraUser>({
    site,
    credentials,
    path: '/rest/api/3/myself',
    method: 'GET',
    fetchImpl,
  });

  const avatarUrl = pickAvatarUrl(raw.avatarUrls);
  return {
    accountId: raw.accountId,
    displayName: raw.displayName,
    ...(raw.emailAddress ? { emailAddress: raw.emailAddress } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    jsmAvailable: false,
  };
}

export async function searchJql(
  site: SiteConfig,
  jql: string,
  options?: SearchJqlOptions,
): Promise<SearchJqlResult> {
  const listCustomFields = (options?.customFields ?? []).filter((f) => f.enabled && f.showInList);
  const fields: string[] = [...SEARCH_FIELDS];
  for (const cf of listCustomFields) {
    if (!fields.includes(cf.id)) {
      fields.push(cf.id);
    }
  }

  const body: Record<string, unknown> = {
    jql: jql.trim(),
    maxResults: options?.maxResults ?? 50,
    fields,
  };

  if (options?.nextPageToken) {
    body.nextPageToken = options.nextPageToken;
  }

  const raw = await atlassianFetch<RawSearchJqlResponse>({
    site,
    credentials: options?.credentials,
    path: '/rest/api/3/search/jql',
    method: 'POST',
    body,
    fetchImpl: options?.fetchImpl,
  });

  const rawIssues = raw.issues ?? [];
  let effectiveAssetLabels = options?.assetLabels ?? {};

  if (listCustomFields.length > 0 && rawIssues.length > 0) {
    const assetRefs = extractAssetRefsFromFields(
      rawIssues.map((i) => i.fields),
      listCustomFields.map((f) => f.id),
    );
    if (assetRefs.length > 0) {
      const { resolved, workspaceId, forbidden } = await resolveAssetObjectLabels(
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
        options?.onResolvedAssets?.(resolved, workspaceId, false);
      } else if (forbidden || (workspaceId && workspaceId !== options?.cachedWorkspaceId)) {
        options?.onResolvedAssets?.({}, workspaceId, forbidden);
      }
    }
  }

  return {
    issues: rawIssues.map((issue) =>
      normalizeIssue(issue, {
        customFields: listCustomFields,
        assetLabels: effectiveAssetLabels,
      }),
    ),
    ...(raw.nextPageToken !== undefined ? { nextPageToken: raw.nextPageToken } : {}),
    ...(raw.isLast !== undefined ? { isLast: raw.isLast } : {}),
  };
}

export async function getApproximateCount(
  site: SiteConfig,
  jql: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<number> {
  const raw = await atlassianFetch<RawApproximateCountResponse>({
    site,
    credentials,
    path: '/rest/api/3/search/approximate-count',
    method: 'POST',
    body: { jql: jql.trim() },
    fetchImpl,
  });

  return typeof raw.count === 'number' ? raw.count : 0;
}

export async function getIssueDetail(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
  options?: GetIssueDetailOptions,
): Promise<IssueDetail> {
  const validKey = assertValidIssueKey(issueKey);
  const enabledCustomFields = (options?.customFields ?? []).filter((f) => f.enabled);
  const fieldsParam =
    enabledCustomFields.length > 0
      ? `${ISSUE_DETAIL_FIELDS},${enabledCustomFields.map((f) => f.id).join(',')}`
      : ISSUE_DETAIL_FIELDS;

  const raw = await atlassianFetch<RawJiraIssueDetail>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}?fields=${fieldsParam}`,
    method: 'GET',
    fetchImpl,
  });

  const base = normalizeIssue(raw);
  const fields = raw.fields ?? {};

  let effectiveAssetLabels = options?.assetLabels ?? {};
  if (enabledCustomFields.length > 0) {
    const assetRefs = extractAssetRefsFromFields(
      [fields],
      enabledCustomFields.map((f) => f.id),
    );
    if (assetRefs.length > 0) {
      const { resolved, workspaceId, forbidden } = await resolveAssetObjectLabels(
        site,
        assetRefs,
        effectiveAssetLabels,
        {
          credentials,
          fetchImpl,
          cachedWorkspaceId: options?.cachedWorkspaceId,
        },
      );
      if (Object.keys(resolved).length > 0) {
        effectiveAssetLabels = { ...effectiveAssetLabels, ...resolved };
        options?.onResolvedAssets?.(resolved, workspaceId, false);
      } else if (forbidden || (workspaceId && workspaceId !== options?.cachedWorkspaceId)) {
        options?.onResolvedAssets?.({}, workspaceId, forbidden);
      }
    }
  }

  const customFieldValues = extractIssueCustomFields(
    fields,
    enabledCustomFields,
    effectiveAssetLabels,
  );

  const description: AdfDoc | string | null = isAdfDoc(fields.description)
    ? fields.description
    : typeof fields.description === 'string'
      ? fields.description
      : null;

  const reporterAvatar = pickAvatarUrl(fields.reporter?.avatarUrls);
  const reporter = fields.reporter
    ? {
        accountId: fields.reporter.accountId,
        displayName: fields.reporter.displayName,
        ...(reporterAvatar ? { avatarUrl: reporterAvatar } : {}),
      }
    : null;

  const labels = Array.isArray(fields.labels)
    ? fields.labels.filter((label): label is string => typeof label === 'string')
    : [];

  const comments: IssueComment[] = (fields.comment?.comments ?? []).map((comment) =>
    normalizeJiraComment(comment),
  );
  const rawCommentTotal =
    typeof fields.comment?.total === 'number' ? fields.comment.total : undefined;
  let effectiveTotal = rawCommentTotal;

  if (effectiveTotal !== undefined && effectiveTotal > comments.length) {
    try {
      const seenCommentIds = new Set(comments.map((c) => c.id));
      let startAt = comments.length;
      for (let page = 0; page < DETAIL_PAGINATION_MAX_PAGES; page += 1) {
        if (startAt >= effectiveTotal) break;
        const pageRes = await atlassianFetch<RawCommentPageResponse>({
          site,
          credentials,
          path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/comment?startAt=${startAt}&maxResults=${DETAIL_PAGINATION_PAGE_SIZE}`,
          method: 'GET',
          fetchImpl,
        });
        const pageComments = Array.isArray(pageRes?.comments) ? pageRes.comments : [];
        if (pageComments.length === 0) break;
        for (const rawComment of pageComments) {
          const normalized = normalizeJiraComment(rawComment);
          if (!seenCommentIds.has(normalized.id)) {
            seenCommentIds.add(normalized.id);
            comments.push(normalized);
          }
        }
        startAt += pageComments.length;
        if (typeof pageRes?.total === 'number') {
          effectiveTotal = pageRes.total;
        }
        if (startAt >= effectiveTotal) break;
      }
    } catch {
      // Non-fatal: keep embedded comments if pagination request fails
    }
  }

  const commentTotal =
    effectiveTotal !== undefined && effectiveTotal >= comments.length
      ? effectiveTotal
      : undefined;

  const dueDate =
    typeof fields.duedate === 'string' && fields.duedate.trim() ? fields.duedate.trim() : null;

  let parent = normalizeLinkedIssueRef(fields.parent);

  let subtasks: LinkedIssueRef[] = Array.isArray(fields.subtasks)
    ? fields.subtasks
        .map((sub) => normalizeLinkedIssueRef(sub))
        .filter((sub): sub is LinkedIssueRef => sub !== null)
    : [];

  const childIssues: LinkedIssueRef[] = [];
  const enrichedByKey = new Map<string, LinkedIssueRef>();
  const normalizedIssueType = base.issueType.name.trim().toLowerCase();
  if (normalizedIssueType === 'epic' || normalizedIssueType === 'initiative') {
    try {
      const childRes = await atlassianFetch<RawSearchJqlResponse>({
        site,
        credentials,
        path: '/rest/api/3/search/jql',
        method: 'POST',
        body: {
          jql: `parent = ${validKey} ORDER BY created ASC`,
          fields: ['summary', 'status', 'issuetype', 'priority', 'assignee', 'updated'],
          maxResults: 50,
        },
        fetchImpl,
      });
      const subtaskKeys = new Set(subtasks.map((s) => s.key));
      const seenChildKeys = new Set<string>();
      for (const rawChild of childRes.issues ?? []) {
        const ref = normalizeLinkedIssueRef(rawChild);
        if (!ref) continue;
        enrichedByKey.set(ref.key, ref);
        if (subtaskKeys.has(ref.key) || seenChildKeys.has(ref.key)) {
          continue;
        }
        seenChildKeys.add(ref.key);
        childIssues.push(ref);
      }
    } catch {
      // Best-effort: never fail getIssueDetail if child issue discovery fails
    }
  }

  let linkedIssues: IssueLinkEntry[] = [];
  if (Array.isArray(fields.issuelinks)) {
    for (const link of fields.issuelinks) {
      if (!link || typeof link !== 'object') continue;
      const linkTypeName =
        typeof link.type?.name === 'string' && link.type.name.trim()
          ? link.type.name.trim()
          : undefined;
      if (link.outwardIssue) {
        const ref = normalizeLinkedIssueRef(link.outwardIssue);
        if (ref) {
          linkedIssues.push({
            id: String(link.id ?? `out-${ref.key}`),
            relation: link.type?.outward || link.type?.name || 'Relates to',
            direction: 'outward',
            ...(linkTypeName ? { typeName: linkTypeName } : {}),
            issue: ref,
          });
        }
      } else if (link.inwardIssue) {
        const ref = normalizeLinkedIssueRef(link.inwardIssue);
        if (ref) {
          linkedIssues.push({
            id: String(link.id ?? `in-${ref.key}`),
            relation: link.type?.inward || link.type?.name || 'Related to',
            direction: 'inward',
            ...(linkTypeName ? { typeName: linkTypeName } : {}),
            issue: ref,
          });
        }
      }
    }
  }

  // Enrich parent, subtasks, and linkedIssues with assignee & updated (Jira's embedded
  // issue ref payload omits assignee and updated). Best-effort: never fails getIssueDetail.
  if (options?.enrichRelatedIssues !== false) {
    const keysToEnrich: string[] = [];
    const seenKeys = new Set<string>();
    const collectIfMissing = (ref?: LinkedIssueRef | null) => {
      if (!ref || seenKeys.has(ref.key)) return;
      const existing = enrichedByKey.get(ref.key);
      const hasAssignee = ref.assignee !== undefined || existing?.assignee !== undefined;
      if (hasAssignee) return;
      try {
        const safeKey = assertValidIssueKey(ref.key);
        seenKeys.add(safeKey);
        keysToEnrich.push(safeKey);
      } catch {
        // Ignore malformed issue keys
      }
    };

    collectIfMissing(parent);
    for (const sub of subtasks) collectIfMissing(sub);
    for (const link of linkedIssues) collectIfMissing(link.issue);

    const cappedKeys = keysToEnrich.slice(0, 50);
    if (cappedKeys.length > 0) {
      try {
        const enrichRes = await atlassianFetch<RawSearchJqlResponse>({
          site,
          credentials,
          path: '/rest/api/3/search/jql',
          method: 'POST',
          body: {
            jql: `key in (${cappedKeys.join(', ')})`,
            fields: ['summary', 'status', 'issuetype', 'priority', 'assignee', 'updated'],
            maxResults: cappedKeys.length,
          },
          fetchImpl,
        });
        for (const rawRel of enrichRes.issues ?? []) {
          const ref = normalizeLinkedIssueRef(rawRel);
          if (ref) {
            enrichedByKey.set(ref.key, ref);
          }
        }
      } catch {
        // Best-effort: never fail getIssueDetail if related issue enrichment fails
      }
    }
  }

  if (enrichedByKey.size > 0) {
    if (parent) {
      parent = mergeLinkedIssueRef(parent, enrichedByKey.get(parent.key));
    }
    subtasks = subtasks.map((sub) => mergeLinkedIssueRef(sub, enrichedByKey.get(sub.key)));
    linkedIssues = linkedIssues.map((entry) => ({
      ...entry,
      issue: mergeLinkedIssueRef(entry.issue, enrichedByKey.get(entry.issue.key)),
    }));
  }

  const attachments: IssueAttachment[] = Array.isArray(fields.attachment)
    ? fields.attachment
        .filter(
          (a): a is RawAttachment =>
            Boolean(a && typeof a.filename === 'string' && a.filename.trim()),
        )
        .map((a) => {
          const contentUrl = sanitizeHttpUrl(a.content);
          const thumbnailUrl = sanitizeHttpUrl(a.thumbnail);
          return {
            id: String(a.id ?? a.filename),
            filename: a.filename!.trim(),
            size: typeof a.size === 'number' && a.size >= 0 ? a.size : 0,
            ...(typeof a.mimeType === 'string' ? { mimeType: a.mimeType } : {}),
            ...(contentUrl ? { contentUrl } : {}),
            ...(thumbnailUrl ? { thumbnailUrl } : {}),
            ...(typeof a.created === 'string' ? { created: a.created } : {}),
          };
        })
    : [];

  const timeTracking = normalizeTimeTracking(fields.timetracking);

  const { customFields: _ignoredSummaryFields, ...baseWithoutCustomFields } = base;
  void _ignoredSummaryFields;

  return {
    ...baseWithoutCustomFields,
    description,
    ...(dueDate ? { dueDate } : {}),
    reporter,
    labels,
    comments,
    ...(commentTotal !== undefined ? { commentTotal } : {}),
    ...(parent ? { parent } : {}),
    ...(subtasks.length > 0 ? { subtasks } : {}),
    ...(childIssues.length > 0 ? { childIssues } : {}),
    ...(linkedIssues.length > 0 ? { linkedIssues } : {}),
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(customFieldValues.length > 0 ? { customFields: customFieldValues } : {}),
    ...(timeTracking ? { timeTracking } : {}),
  };
}

export async function getFavouriteFilters(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<JiraFilter[]> {
  const raw = await atlassianFetch<RawJiraFilter[]>({
    site,
    credentials,
    path: '/rest/api/3/filter/favourite',
    method: 'GET',
    fetchImpl,
  });

  if (!Array.isArray(raw)) {
    return [];
  }

  const filters: JiraFilter[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const id = entry.id !== undefined ? String(entry.id) : '';
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    const jql = typeof entry.jql === 'string' ? entry.jql.trim() : '';
    if (!id || !name || !jql) continue;
    filters.push({
      id,
      name,
      jql,
      ...(typeof entry.description === 'string' && entry.description.trim()
        ? { description: entry.description.trim() }
        : {}),
    });
  }
  return filters;
}

export async function getIssuePermissions(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssuePermissions> {
  const validKey = assertValidIssueKey(issueKey);
  const raw = await atlassianFetch<RawMyPermissionsResponse>({
    site,
    credentials,
    path: `/rest/api/3/mypermissions?issueKey=${encodeURIComponent(validKey)}&permissions=ADD_COMMENTS,ASSIGN_ISSUES,TRANSITION_ISSUES,EDIT_ISSUES,EDIT_OWN_COMMENTS,EDIT_ALL_COMMENTS,DELETE_OWN_COMMENTS,DELETE_ALL_COMMENTS,WORK_ON_ISSUES,EDIT_OWN_WORKLOGS,EDIT_ALL_WORKLOGS,DELETE_OWN_WORKLOGS,DELETE_ALL_WORKLOGS,CREATE_ATTACHMENTS`,
    method: 'GET',
    fetchImpl,
  });

  const perms = raw.permissions ?? {};
  return {
    canComment: Boolean(perms.ADD_COMMENTS?.havePermission),
    canAssign: Boolean(perms.ASSIGN_ISSUES?.havePermission),
    canTransition: Boolean(perms.TRANSITION_ISSUES?.havePermission),
    canEdit: Boolean(perms.EDIT_ISSUES?.havePermission),
    canAttach: Boolean(perms.CREATE_ATTACHMENTS?.havePermission),
    canEditOwnComments: Boolean(perms.EDIT_OWN_COMMENTS?.havePermission),
    canEditAllComments: Boolean(perms.EDIT_ALL_COMMENTS?.havePermission),
    canDeleteOwnComments: Boolean(perms.DELETE_OWN_COMMENTS?.havePermission),
    canDeleteAllComments: Boolean(perms.DELETE_ALL_COMMENTS?.havePermission),
    canLogWork: Boolean(perms.WORK_ON_ISSUES?.havePermission),
    canEditOwnWorklogs: Boolean(perms.EDIT_OWN_WORKLOGS?.havePermission),
    canEditAllWorklogs: Boolean(perms.EDIT_ALL_WORKLOGS?.havePermission),
    canDeleteOwnWorklogs: Boolean(perms.DELETE_OWN_WORKLOGS?.havePermission),
    canDeleteAllWorklogs: Boolean(perms.DELETE_ALL_WORKLOGS?.havePermission),
  };
}

interface RawWatchersResponse {
  watchCount?: number;
  isWatching?: boolean;
}

export async function getIssueWatchers(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueWatchers> {
  const validKey = assertValidIssueKey(issueKey);
  const raw = await atlassianFetch<RawWatchersResponse>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/watchers`,
    method: 'GET',
    fetchImpl,
  });

  return {
    watchCount: typeof raw?.watchCount === 'number' && raw.watchCount >= 0 ? raw.watchCount : 0,
    isWatching: Boolean(raw?.isWatching),
  };
}

export async function getPriorities(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<JiraPriority[]> {
  const raw = await atlassianFetch<RawPriority[]>({
    site,
    credentials,
    path: '/rest/api/3/priority',
    method: 'GET',
    fetchImpl,
  });
  if (!Array.isArray(raw)) return [];
  const list: JiraPriority[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const id = entry.id !== undefined ? String(entry.id) : '';
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (!id || !name) continue;
    list.push({
      id,
      name,
      ...(typeof entry.iconUrl === 'string' ? { iconUrl: entry.iconUrl } : {}),
    });
  }
  return list;
}

export async function discoverSpaces(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<JiraSpace[]> {
  const seenKeys = new Set<string>();
  const spaces: JiraSpace[] = [];
  let startAt = 0;

  for (let page = 0; page < SPACE_DISCOVERY_MAX_PAGES; page += 1) {
    const raw = await atlassianFetch<RawProjectSearchResponse>({
      site,
      credentials,
      path: `/rest/api/3/project/search?maxResults=${SPACE_DISCOVERY_PAGE_SIZE}&startAt=${startAt}&orderBy=name`,
      method: 'GET',
      fetchImpl,
    });

    const values = Array.isArray(raw?.values) ? raw.values : [];
    if (values.length === 0) {
      break;
    }

    for (const entry of values) {
      if (!entry || typeof entry !== 'object') {
        continue;
      }
      const id = entry.id !== undefined ? String(entry.id).trim() : '';
      const key = typeof entry.key === 'string' ? entry.key.trim().toUpperCase() : '';
      const name = typeof entry.name === 'string' ? entry.name.trim() : '';
      if (!id || !key || !name || seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);

      const projectTypeKey =
        typeof entry.projectTypeKey === 'string' && entry.projectTypeKey.trim()
          ? entry.projectTypeKey.trim()
          : undefined;
      const avatarUrl = sanitizeHttpUrl(pickAvatarUrl(entry.avatarUrls));

      spaces.push({
        id,
        key,
        name,
        ...(projectTypeKey ? { projectTypeKey } : {}),
        ...(avatarUrl ? { avatarUrl } : {}),
      });
    }

    if (raw?.isLast === true) {
      break;
    }

    const nextStartAt =
      typeof raw?.startAt === 'number' ? raw.startAt + values.length : startAt + values.length;
    if (typeof raw?.total === 'number' && nextStartAt >= raw.total) {
      break;
    }
    startAt = nextStartAt;
  }

  return spaces;
}

export async function getIssueChangelog(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueHistoryEntry[]> {
  const validKey = assertValidIssueKey(issueKey);
  const seenIds = new Set<string>();
  const entries: IssueHistoryEntry[] = [];
  let startAt = 0;

  for (let page = 0; page < DETAIL_PAGINATION_MAX_PAGES; page += 1) {
    const raw = await atlassianFetch<RawChangelogResponse>({
      site,
      credentials,
      path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/changelog?startAt=${startAt}&maxResults=${DETAIL_PAGINATION_PAGE_SIZE}`,
      method: 'GET',
      fetchImpl,
    });

    const values = Array.isArray(raw?.values) ? raw.values : [];
    if (values.length === 0) {
      break;
    }

    for (const entry of values) {
      const items: IssueHistoryItem[] = Array.isArray(entry.items)
        ? entry.items
            .filter((it) => typeof it?.field === 'string' && it.field.trim().length > 0)
            .map((it) => ({
              field: it.field!.trim(),
              ...(typeof it.fromString === 'string' && it.fromString.trim()
                ? { fromString: it.fromString.trim() }
                : {}),
              ...(typeof it.toString === 'string' && it.toString.trim()
                ? { toString: it.toString.trim() }
                : {}),
            }))
        : [];
      if (items.length === 0) continue;
      const id = String(entry.id ?? `${entry.created ?? ''}-${entries.length}`);
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const avatarUrl = sanitizeHttpUrl(pickAvatarUrl(entry.author?.avatarUrls));
      entries.push({
        id,
        author: {
          ...(entry.author?.accountId ? { accountId: entry.author.accountId } : {}),
          displayName: entry.author?.displayName ?? 'Unknown',
          ...(avatarUrl ? { avatarUrl } : {}),
        },
        created: typeof entry.created === 'string' ? entry.created : '',
        items,
      });
    }

    if (raw?.isLast === true) {
      break;
    }
    const nextStartAt =
      typeof raw?.startAt === 'number' ? raw.startAt + values.length : startAt + values.length;
    if (typeof raw?.total !== 'number' || nextStartAt >= raw.total) {
      break;
    }
    startAt = nextStartAt;
  }

  return entries;
}

export async function getIssueWorklogs(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueWorklogEntry[]> {
  const validKey = assertValidIssueKey(issueKey);
  const seenIds = new Set<string>();
  const entries: IssueWorklogEntry[] = [];
  let startAt = 0;

  for (let page = 0; page < DETAIL_PAGINATION_MAX_PAGES; page += 1) {
    const raw = await atlassianFetch<RawWorklogResponse>({
      site,
      credentials,
      path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/worklog?startAt=${startAt}&maxResults=${DETAIL_PAGINATION_PAGE_SIZE}`,
      method: 'GET',
      fetchImpl,
    });

    const worklogs = Array.isArray(raw?.worklogs) ? raw.worklogs : [];
    if (worklogs.length === 0) {
      break;
    }

    for (let idx = 0; idx < worklogs.length; idx += 1) {
      const normalized = normalizeJiraWorklog(worklogs[idx], `wl-${startAt + idx}`);
      if (seenIds.has(normalized.id)) continue;
      seenIds.add(normalized.id);
      entries.push(normalized);
    }

    const nextStartAt =
      typeof raw?.startAt === 'number' ? raw.startAt + worklogs.length : startAt + worklogs.length;
    if (typeof raw?.total !== 'number' || nextStartAt >= raw.total) {
      break;
    }
    startAt = nextStartAt;
  }

  return entries;
}
