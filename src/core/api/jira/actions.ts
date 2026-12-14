import { textToAdf, type AdfMentionRef } from '../../adf/builder.ts';
import type { ApiTokenCredentials, SiteConfig } from '../../storage/schema.ts';
import {
  ApiError,
  assertValidIssueKey,
  assertValidPathSegment,
  atlassianFetch,
  atlassianUploadFile,
} from '../client.ts';
import {
  formatJiraWorklogStarted,
  isValidJiraDuration,
  normalizeJiraComment,
  normalizeJiraWorklog,
  normalizeMentionUsers,
  normalizeStatusCategory,
  normalizeTransitionRequiredFields,
  normalizeTransitionScreenFields,
  sanitizeHttpUrl,
} from './normalize.ts';
import type {
  IssueAttachment,
  IssueComment,
  IssueTransition,
  IssueWorklogEntry,
  MentionUser,
  RawAttachment,
  RawJiraComment,
  RawJiraUser,
  RawJiraWorklog,
  RawTransitionFieldMeta,
  RawTransitionsResponse,
  TransitionRequiredField,
  WorklogAdjustEstimate,
  WorklogInput,
} from './types.ts';

interface RawEditMetaResponse {
  fields?: Record<string, RawTransitionFieldMeta>;
}

const SAFE_FIELD_KEY_RE = /^[A-Za-z0-9_.-]+$/;
const FORBIDDEN_FIELD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeTransitionFields(fields: unknown): Record<string, unknown> {
  if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) {
    throw new ApiError('VALIDATION_ERROR', 'Transition fields must be a plain object.');
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
    if (!SAFE_FIELD_KEY_RE.test(key) || FORBIDDEN_FIELD_KEYS.has(key)) {
      throw new ApiError('VALIDATION_ERROR', `Invalid transition field key: ${key}`);
    }
    clean[key] = value;
  }
  return clean;
}

export async function addJiraComment(
  site: SiteConfig,
  issueKey: string,
  bodyText: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
  mentions?: readonly AdfMentionRef[],
): Promise<IssueComment> {
  const validKey = assertValidIssueKey(issueKey);
  const raw = await atlassianFetch<RawJiraComment>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/comment`,
    method: 'POST',
    body: { body: textToAdf(bodyText, mentions) },
    fetchImpl,
  });

  return normalizeJiraComment(raw, false);
}

export async function updateJiraComment(
  site: SiteConfig,
  issueKey: string,
  commentId: string,
  bodyText: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
  mentions?: readonly AdfMentionRef[],
): Promise<IssueComment> {
  const validKey = assertValidIssueKey(issueKey);
  const validCommentId = assertValidPathSegment(commentId, 'comment ID');
  const raw = await atlassianFetch<RawJiraComment>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/comment/${encodeURIComponent(validCommentId)}`,
    method: 'PUT',
    body: { body: textToAdf(bodyText, mentions) },
    fetchImpl,
  });

  return normalizeJiraComment(raw, false);
}

export async function deleteJiraComment(
  site: SiteConfig,
  issueKey: string,
  commentId: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const validKey = assertValidIssueKey(issueKey);
  const validCommentId = assertValidPathSegment(commentId, 'comment ID');
  await atlassianFetch<void>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/comment/${encodeURIComponent(validCommentId)}`,
    method: 'DELETE',
    fetchImpl,
  });
}

export async function searchMentionUsers(
  site: SiteConfig,
  issueKey: string,
  query: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<MentionUser[]> {
  const validKey = assertValidIssueKey(issueKey);
  const trimmed = query.trim().slice(0, 100);
  const encodedQuery = encodeURIComponent(trimmed);

  try {
    const raw = await atlassianFetch<RawJiraUser[]>({
      site,
      credentials,
      path: `/rest/api/3/user/search?query=${encodedQuery}&maxResults=10`,
      method: 'GET',
      fetchImpl,
    });
    return normalizeMentionUsers(raw);
  } catch (error) {
    // Fall back to issue-scoped assignable users if Browse Users global permission is restricted
    if (error instanceof ApiError && error.code === 'FORBIDDEN') {
      try {
        const raw = await atlassianFetch<RawJiraUser[]>({
          site,
          credentials,
          path: `/rest/api/3/user/assignable/search?issueKey=${encodeURIComponent(validKey)}&query=${encodedQuery}&maxResults=10`,
          method: 'GET',
          fetchImpl,
        });
        return normalizeMentionUsers(raw);
      } catch {
        return [];
      }
    }
    throw error;
  }
}

export async function getTransitions(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueTransition[]> {
  const validKey = assertValidIssueKey(issueKey);
  const raw = await atlassianFetch<RawTransitionsResponse>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/transitions?expand=transitions.fields`,
    method: 'GET',
    fetchImpl,
  });

  return (raw.transitions ?? []).map((transition) => {
    const requiredFields = normalizeTransitionRequiredFields(transition.fields);
    const screenFields = normalizeTransitionScreenFields(transition.fields, false);
    return {
      id: String(transition.id ?? ''),
      name: transition.name ?? '',
      to: {
        id: String(transition.to?.id ?? ''),
        name: transition.to?.name ?? '',
        categoryKey: normalizeStatusCategory(transition.to?.statusCategory?.key),
      },
      ...(transition.hasScreen !== undefined ? { hasScreen: Boolean(transition.hasScreen) } : {}),
      ...(requiredFields.length > 0 ? { requiredFields } : {}),
      ...(screenFields.length > 0 ? { screenFields } : {}),
    };
  });
}

export async function getIssueEditMetaFields(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<TransitionRequiredField[]> {
  const validKey = assertValidIssueKey(issueKey);
  const raw = await atlassianFetch<RawEditMetaResponse>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/editmeta`,
    method: 'GET',
    fetchImpl,
  });

  return normalizeTransitionScreenFields(raw.fields, true);
}

export async function transitionIssue(
  site: SiteConfig,
  issueKey: string,
  transitionId: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
  fields?: Record<string, unknown>,
  editFields?: Record<string, unknown>,
): Promise<void> {
  const validKey = assertValidIssueKey(issueKey);
  if (typeof transitionId !== 'string' || !transitionId.trim()) {
    throw new ApiError('VALIDATION_ERROR', 'Transition ID is required.');
  }

  if (editFields !== undefined) {
    const cleanEditFields = sanitizeTransitionFields(editFields);
    if (Object.keys(cleanEditFields).length > 0) {
      await atlassianFetch<void>({
        site,
        credentials,
        path: `/rest/api/3/issue/${encodeURIComponent(validKey)}`,
        method: 'PUT',
        body: { fields: cleanEditFields },
        fetchImpl,
      });
    }
  }

  const body: Record<string, unknown> = {
    transition: { id: transitionId.trim() },
  };
  if (fields !== undefined) {
    const cleanFields = sanitizeTransitionFields(fields);
    if (Object.keys(cleanFields).length > 0) {
      body.fields = cleanFields;
    }
  }

  await atlassianFetch<void>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/transitions`,
    method: 'POST',
    body,
    fetchImpl,
  });
}

export async function searchAssignableUsers(
  site: SiteConfig,
  issueKey: string,
  query: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<MentionUser[]> {
  const validKey = assertValidIssueKey(issueKey);
  const trimmed = query.trim().slice(0, 100);
  const raw = await atlassianFetch<RawJiraUser[]>({
    site,
    credentials,
    path: `/rest/api/3/user/assignable/search?issueKey=${encodeURIComponent(validKey)}&query=${encodeURIComponent(trimmed)}&maxResults=10`,
    method: 'GET',
    fetchImpl,
  });
  return normalizeMentionUsers(raw);
}

export async function updateIssueFields(
  site: SiteConfig,
  issueKey: string,
  fields: { priority?: { id: string }; labels?: string[]; duedate?: string | null },
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const validKey = assertValidIssueKey(issueKey);
  const payload: Record<string, unknown> = {};
  if (fields.priority) {
    if (!fields.priority.id || !fields.priority.id.trim()) {
      throw new ApiError('VALIDATION_ERROR', 'Priority ID is required.');
    }
    payload.priority = { id: fields.priority.id.trim() };
  }
  if (fields.labels !== undefined) {
    payload.labels = fields.labels
      .map((l) => l.trim().replace(/\s+/g, '-'))
      .filter((l) => l.length > 0)
      .slice(0, 50);
  }
  if (fields.duedate !== undefined) {
    if (fields.duedate === null) {
      payload.duedate = null;
    } else if (typeof fields.duedate !== 'string') {
      throw new ApiError('VALIDATION_ERROR', 'Due date must be formatted as YYYY-MM-DD.');
    } else if (fields.duedate.trim() === '') {
      payload.duedate = null;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(fields.duedate.trim())) {
      payload.duedate = fields.duedate.trim();
    } else {
      throw new ApiError('VALIDATION_ERROR', 'Due date must be formatted as YYYY-MM-DD.');
    }
  }
  if (Object.keys(payload).length === 0) {
    return;
  }
  await atlassianFetch<void>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}`,
    method: 'PUT',
    body: { fields: payload },
    fetchImpl,
  });
}

export async function assignIssue(
  site: SiteConfig,
  issueKey: string,
  accountId: string | null,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const validKey = assertValidIssueKey(issueKey);
  let normalizedAccountId: string | null;
  if (accountId === null) {
    normalizedAccountId = null;
  } else if (
    typeof accountId === 'string' &&
    accountId.trim().length > 0 &&
    accountId.trim() !== '-1'
  ) {
    normalizedAccountId = accountId.trim();
  } else {
    throw new ApiError('VALIDATION_ERROR', 'Invalid Jira accountId.');
  }

  await atlassianFetch<void>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/assignee`,
    method: 'PUT',
    body: { accountId: normalizedAccountId },
    fetchImpl,
  });
}

function buildWorklogAdjustQuery(
  adjustEstimate?: WorklogAdjustEstimate,
  newEstimate?: string,
  reduceBy?: string,
): string {
  if (!adjustEstimate || adjustEstimate === 'auto') {
    return '';
  }
  const params = new URLSearchParams();
  params.set('adjustEstimate', adjustEstimate);
  if (adjustEstimate === 'new') {
    const trimmed = typeof newEstimate === 'string' ? newEstimate.trim() : '';
    if (!isValidJiraDuration(trimmed)) {
      throw new ApiError(
        'VALIDATION_ERROR',
        'New remaining estimate must be a valid Jira duration (e.g. 1h 30m).',
      );
    }
    params.set('newEstimate', trimmed);
  } else if (adjustEstimate === 'manual') {
    const trimmed = typeof reduceBy === 'string' ? reduceBy.trim() : '';
    if (!isValidJiraDuration(trimmed)) {
      throw new ApiError(
        'VALIDATION_ERROR',
        'Reduce by duration must be a valid Jira duration (e.g. 30m).',
      );
    }
    params.set('reduceBy', trimmed);
  }
  return `?${params.toString()}`;
}

export async function addIssueWorklog(
  site: SiteConfig,
  issueKey: string,
  input: WorklogInput,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueWorklogEntry> {
  const validKey = assertValidIssueKey(issueKey);
  const timeSpent = typeof input.timeSpent === 'string' ? input.timeSpent.trim() : '';
  if (!isValidJiraDuration(timeSpent)) {
    throw new ApiError(
      'VALIDATION_ERROR',
      'Time spent must be a valid Jira duration (e.g. 1h 30m, 45m, 2d).',
    );
  }

  const body: Record<string, unknown> = { timeSpent };
  if (typeof input.started === 'string' && input.started.trim()) {
    try {
      body.started = formatJiraWorklogStarted(input.started.trim());
    } catch {
      throw new ApiError('VALIDATION_ERROR', 'Invalid worklog start date.');
    }
  }
  if (typeof input.commentText === 'string' && input.commentText.trim()) {
    body.comment = textToAdf(input.commentText.trim());
  }

  const qs = buildWorklogAdjustQuery(input.adjustEstimate, input.newEstimate, input.reduceBy);

  const raw = await atlassianFetch<RawJiraWorklog>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/worklog${qs}`,
    method: 'POST',
    body,
    fetchImpl,
  });

  return normalizeJiraWorklog(raw);
}

export async function updateIssueWorklog(
  site: SiteConfig,
  issueKey: string,
  worklogId: string,
  input: WorklogInput,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueWorklogEntry> {
  const validKey = assertValidIssueKey(issueKey);
  const validWorklogId = assertValidPathSegment(worklogId, 'worklog ID');
  const timeSpent = typeof input.timeSpent === 'string' ? input.timeSpent.trim() : '';
  if (!isValidJiraDuration(timeSpent)) {
    throw new ApiError(
      'VALIDATION_ERROR',
      'Time spent must be a valid Jira duration (e.g. 1h 30m, 45m, 2d).',
    );
  }

  const body: Record<string, unknown> = { timeSpent };
  if (typeof input.started === 'string' && input.started.trim()) {
    try {
      body.started = formatJiraWorklogStarted(input.started.trim());
    } catch {
      throw new ApiError('VALIDATION_ERROR', 'Invalid worklog start date.');
    }
  }
  if (input.commentText !== undefined) {
    const trimmedComment = input.commentText.trim();
    body.comment = trimmedComment
      ? textToAdf(trimmedComment)
      : { type: 'doc', version: 1, content: [] };
  }

  const qs = buildWorklogAdjustQuery(input.adjustEstimate, input.newEstimate, input.reduceBy);

  const raw = await atlassianFetch<RawJiraWorklog>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/worklog/${encodeURIComponent(validWorklogId)}${qs}`,
    method: 'PUT',
    body,
    fetchImpl,
  });

  return normalizeJiraWorklog(raw, validWorklogId);
}

export async function deleteIssueWorklog(
  site: SiteConfig,
  issueKey: string,
  worklogId: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const validKey = assertValidIssueKey(issueKey);
  const validWorklogId = assertValidPathSegment(worklogId, 'worklog ID');
  await atlassianFetch<void>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/worklog/${encodeURIComponent(validWorklogId)}`,
    method: 'DELETE',
    fetchImpl,
  });
}

export async function watchIssue(
  site: SiteConfig,
  issueKey: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const validKey = assertValidIssueKey(issueKey);
  await atlassianFetch<void>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/watchers`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    fetchImpl,
  });
}

export async function unwatchIssue(
  site: SiteConfig,
  issueKey: string,
  accountId: string,
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const validKey = assertValidIssueKey(issueKey);
  const trimmedAccountId = typeof accountId === 'string' ? accountId.trim() : '';
  if (!trimmedAccountId) {
    throw new ApiError('VALIDATION_ERROR', 'Invalid Jira accountId.');
  }
  await atlassianFetch<void>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/watchers?accountId=${encodeURIComponent(trimmedAccountId)}`,
    method: 'DELETE',
    fetchImpl,
  });
}

export async function uploadIssueAttachment(
  site: SiteConfig,
  issueKey: string,
  file: { filename: string; mimeType: string; bytes: Uint8Array },
  credentials?: ApiTokenCredentials,
  fetchImpl?: typeof fetch,
): Promise<IssueAttachment[]> {
  const validKey = assertValidIssueKey(issueKey);
  const rawFilename = typeof file.filename === 'string' ? file.filename.trim() : '';
  if (!rawFilename) {
    throw new ApiError('VALIDATION_ERROR', 'Attachment filename is required.');
  }
  const filename =
    rawFilename
      .replace(/^.*[/\\]/, '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x1f\x7f]/g, '')
      .trim()
      .slice(0, 255) || 'attachment';
  if (!(file.bytes instanceof Uint8Array) || file.bytes.byteLength === 0) {
    throw new ApiError('VALIDATION_ERROR', 'Attachment file cannot be empty.');
  }

  const form = new FormData();
  const blobBytes = new Uint8Array(file.bytes);
  form.append(
    'file',
    new Blob([blobBytes], { type: file.mimeType || 'application/octet-stream' }),
    filename,
  );

  const raw = await atlassianUploadFile<RawAttachment[]>({
    site,
    credentials,
    path: `/rest/api/3/issue/${encodeURIComponent(validKey)}/attachments`,
    formData: form,
    fetchImpl,
  });

  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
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
    });
}
