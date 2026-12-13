import { isAdfDoc, type AdfDoc } from '../../adf/types.ts';
import type { IssueSummary } from '../../storage/schema.ts';
import { extractSummaryCustomFields } from '../customFields.ts';
import type {
  IssueComment,
  IssueTimeTracking,
  IssueWorklogEntry,
  LinkedIssueRef,
  MentionUser,
  NormalizeIssueOptions,
  RawJiraComment,
  RawJiraIssue,
  RawJiraUser,
  RawJiraWorklog,
  RawLinkedIssue,
  RawTransitionFieldMeta,
  TransitionAllowedValue,
  TransitionRequiredField,
} from './types.ts';

const SELECT_SCHEMA_TYPES = new Set([
  'resolution',
  'option',
  'priority',
  'version',
  'component',
  'group',
]);

export function pickAvatarUrl(avatarUrls?: Record<string, string>): string | undefined {
  if (!avatarUrls) {
    return undefined;
  }
  return avatarUrls['48x48'] ?? avatarUrls['32x32'] ?? avatarUrls['24x24'] ?? avatarUrls['16x16'];
}

export function normalizeStatusCategory(
  key?: string,
): 'new' | 'indeterminate' | 'done' | 'undefined' {
  if (key === 'new' || key === 'indeterminate' || key === 'done') {
    return key;
  }
  return 'undefined';
}

export function sanitizeHttpUrl(rawUrl?: string): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return undefined;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function normalizeIssue(raw: RawJiraIssue, options?: NormalizeIssueOptions): IssueSummary {
  const fields = raw.fields ?? {};
  const projectKey = fields.project?.key ?? raw.key.split('-')[0] ?? '';
  const projectName =
    typeof fields.project?.name === 'string' && fields.project.name.trim()
      ? fields.project.name.trim()
      : undefined;
  const projectAvatarUrl = sanitizeHttpUrl(pickAvatarUrl(fields.project?.avatarUrls));

  const summaryCustomFields =
    options?.customFields && options.customFields.length > 0
      ? extractSummaryCustomFields(fields, options.customFields, options.assetLabels ?? {})
      : [];

  const issue: IssueSummary = {
    id: raw.id,
    key: raw.key,
    summary: fields.summary ?? '',
    issueType: {
      name: fields.issuetype?.name ?? 'Issue',
      ...(fields.issuetype?.iconUrl ? { iconUrl: fields.issuetype.iconUrl } : {}),
    },
    status: {
      id: fields.status?.id ?? '',
      name: fields.status?.name ?? 'Unknown',
      categoryKey: normalizeStatusCategory(fields.status?.statusCategory?.key),
    },
    assignee: fields.assignee
      ? {
          accountId: fields.assignee.accountId,
          displayName: fields.assignee.displayName,
          ...(pickAvatarUrl(fields.assignee.avatarUrls)
            ? { avatarUrl: pickAvatarUrl(fields.assignee.avatarUrls) }
            : {}),
        }
      : null,
    projectKey,
    ...(projectName ? { projectName } : {}),
    ...(projectAvatarUrl ? { projectAvatarUrl } : {}),
    updated: fields.updated ?? '',
    created: fields.created ?? '',
    ...(fields.project?.projectTypeKey === 'service_desk' ? { isJsmRequest: true } : {}),
    ...(summaryCustomFields.length > 0 ? { customFields: summaryCustomFields } : {}),
  };

  if (fields.priority) {
    issue.priority = {
      id: fields.priority.id ?? '',
      name: fields.priority.name ?? '',
      ...(fields.priority.iconUrl ? { iconUrl: fields.priority.iconUrl } : {}),
    };
  }

  return issue;
}

function normalizeSingleTransitionField(
  key: string,
  meta: RawTransitionFieldMeta,
  viaEdit = false,
): TransitionRequiredField {
  const name = typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : key;
  const schemaType = meta.schema?.type;
  const rawAllowed = Array.isArray(meta.allowedValues) ? meta.allowedValues : [];
  let valueFormat: 'id' | 'name' | 'value' = 'id';
  const allowedValues: TransitionAllowedValue[] = rawAllowed
    .map((entry) => {
      const rawId =
        entry?.id !== undefined && String(entry.id).trim() ? String(entry.id).trim() : '';
      const rawName =
        typeof entry?.name === 'string' && entry.name.trim() ? entry.name.trim() : '';
      const rawVal =
        typeof entry?.value === 'string' && entry.value.trim() ? entry.value.trim() : '';

      if (rawId) {
        return { id: rawId, label: rawName || rawVal || rawId };
      }
      if (rawName) {
        valueFormat = 'name';
        return { id: rawName, label: rawName };
      }
      if (rawVal) {
        valueFormat = 'value';
        return { id: rawVal, label: rawVal };
      }
      return null;
    })
    .filter((entry): entry is TransitionAllowedValue => entry !== null);

  let kind: TransitionRequiredField['kind'] = 'unsupported';
  const isRichSystemField =
    meta.schema?.system === 'description' || meta.schema?.system === 'environment';
  if (allowedValues.length > 0 && schemaType === 'array') {
    kind = 'multiselect';
  } else if (allowedValues.length > 0 && schemaType && SELECT_SCHEMA_TYPES.has(schemaType)) {
    kind = 'select';
  } else if (
    schemaType === 'string' &&
    !isRichSystemField &&
    Boolean(meta.schema?.custom?.includes('textarea'))
  ) {
    kind = 'textarea';
  } else if (
    schemaType === 'string' &&
    !isRichSystemField &&
    !meta.schema?.custom?.includes('textarea')
  ) {
    kind = 'text';
  } else if (schemaType === 'number') {
    kind = 'number';
  } else if (schemaType === 'date') {
    kind = 'date';
  }

  const hasAllowedValues = kind === 'select' || kind === 'multiselect';
  return {
    key,
    name,
    kind,
    ...(schemaType ? { schemaType } : {}),
    ...(hasAllowedValues && valueFormat !== 'id' ? { valueFormat } : {}),
    ...(hasAllowedValues ? { allowedValues } : {}),
    ...(viaEdit ? { viaEdit: true } : {}),
  };
}

export function normalizeTransitionRequiredFields(
  fields?: Record<string, RawTransitionFieldMeta>,
): TransitionRequiredField[] {
  if (!fields || typeof fields !== 'object') {
    return [];
  }

  const required: TransitionRequiredField[] = [];
  for (const [key, meta] of Object.entries(fields)) {
    if (!meta || meta.required !== true || meta.hasDefaultValue === true) {
      continue;
    }
    required.push(normalizeSingleTransitionField(key, meta, false));
  }

  return required;
}

export function normalizeTransitionScreenFields(
  fields?: Record<string, RawTransitionFieldMeta>,
  viaEdit = false,
): TransitionRequiredField[] {
  if (!fields || typeof fields !== 'object') {
    return [];
  }

  const normalized: TransitionRequiredField[] = [];
  for (const [key, meta] of Object.entries(fields)) {
    if (!meta) continue;
    if (!viaEdit && meta.required === true && meta.hasDefaultValue !== true) {
      continue;
    }
    normalized.push(normalizeSingleTransitionField(key, meta, viaEdit));
  }
  return normalized;
}

/**
 * Matches fields mentioned in a Jira workflow validator error message
 * (e.g. "Field Approver Groups (Checkbox) is required.") against candidate fields.
 */
export function matchMissingTransitionFields(
  errorMessage: string,
  candidates: readonly TransitionRequiredField[],
): TransitionRequiredField[] {
  const lowerMsg = errorMessage.trim().toLowerCase();
  if (!lowerMsg || candidates.length === 0) {
    return [];
  }

  // Check longer names first to avoid a short field name accidentally shadowing a longer one
  const sorted = [...candidates].sort((a, b) => b.name.length - a.name.length);
  const matched: TransitionRequiredField[] = [];
  const seenKeys = new Set<string>();

  for (const field of sorted) {
    if (seenKeys.has(field.key)) continue;
    const lowerName = field.name.trim().toLowerCase();
    const lowerKey = field.key.trim().toLowerCase();
    const nameMatch = lowerName.length >= 2 && lowerMsg.includes(lowerName);
    const keyMatch = lowerKey.length >= 2 && lowerMsg.includes(lowerKey);
    if (nameMatch || keyMatch) {
      seenKeys.add(field.key);
      matched.push(field);
    }
  }

  return matched;
}

export function normalizeJiraComment(
  comment: RawJiraComment,
  isInternalOverride?: boolean,
): IssueComment {
  const authorAvatar = pickAvatarUrl(comment.author?.avatarUrls);
  const body: AdfDoc | string = isAdfDoc(comment.body)
    ? comment.body
    : typeof comment.body === 'string'
      ? comment.body
      : '';

  return {
    id: String(comment.id ?? ''),
    author: {
      ...(comment.author?.accountId ? { accountId: comment.author.accountId } : {}),
      displayName: comment.author?.displayName ?? 'Unknown',
      ...(authorAvatar ? { avatarUrl: authorAvatar } : {}),
    },
    body,
    created: comment.created ?? '',
    updated: comment.updated ?? comment.created ?? '',
    isInternal: isInternalOverride ?? comment.jsdPublic === false,
  };
}

export function normalizeLinkedIssueRef(raw?: RawLinkedIssue | null): LinkedIssueRef | null {
  const key = typeof raw?.key === 'string' ? raw.key.trim() : '';
  if (!key) return null;
  const f = raw?.fields;
  const statusName = typeof f?.status?.name === 'string' ? f.status.name : '';
  const typeName = typeof f?.issuetype?.name === 'string' ? f.issuetype.name : '';
  const typeIconUrl = sanitizeHttpUrl(f?.issuetype?.iconUrl);
  const priorityName = typeof f?.priority?.name === 'string' ? f.priority.name : '';
  const priorityIconUrl = sanitizeHttpUrl(f?.priority?.iconUrl);

  let assignee: LinkedIssueRef['assignee'];
  if (f?.assignee === null) {
    assignee = null;
  } else if (f?.assignee && typeof f.assignee === 'object') {
    const displayName =
      typeof f.assignee.displayName === 'string' ? f.assignee.displayName.trim() : '';
    if (displayName) {
      const avatarUrl = sanitizeHttpUrl(pickAvatarUrl(f.assignee.avatarUrls));
      assignee = {
        ...(typeof f.assignee.accountId === 'string' && f.assignee.accountId.trim()
          ? { accountId: f.assignee.accountId.trim() }
          : {}),
        displayName,
        ...(avatarUrl ? { avatarUrl } : {}),
      };
    }
  }

  const updated =
    typeof f?.updated === 'string' && f.updated.trim() ? f.updated.trim() : undefined;

  return {
    key,
    summary: typeof f?.summary === 'string' ? f.summary : '',
    ...(statusName
      ? {
          status: {
            name: statusName,
            categoryKey: normalizeStatusCategory(f?.status?.statusCategory?.key),
          },
        }
      : {}),
    ...(typeName
      ? {
          issueType: {
            name: typeName,
            ...(typeIconUrl ? { iconUrl: typeIconUrl } : {}),
          },
        }
      : {}),
    ...(priorityName
      ? {
          priority: {
            name: priorityName,
            ...(priorityIconUrl ? { iconUrl: priorityIconUrl } : {}),
          },
        }
      : {}),
    ...(assignee !== undefined ? { assignee } : {}),
    ...(updated ? { updated } : {}),
  };
}

export function mergeLinkedIssueRef(
  base: LinkedIssueRef,
  enriched?: LinkedIssueRef,
): LinkedIssueRef {
  if (!enriched) return base;
  const status = enriched.status ?? base.status;
  const issueType = enriched.issueType ?? base.issueType;
  const priority = enriched.priority ?? base.priority;
  const assignee = enriched.assignee !== undefined ? enriched.assignee : base.assignee;
  const updated = enriched.updated ?? base.updated;
  return {
    key: base.key,
    summary: enriched.summary || base.summary,
    ...(status ? { status } : {}),
    ...(issueType ? { issueType } : {}),
    ...(priority ? { priority } : {}),
    ...(assignee !== undefined ? { assignee } : {}),
    ...(updated ? { updated } : {}),
  };
}

export function normalizeMentionUsers(raw: unknown): MentionUser[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const users: MentionUser[] = [];
  for (const entry of raw as RawJiraUser[]) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.active === false) continue;
    if (entry.accountType && entry.accountType !== 'atlassian') continue;
    const accountId = typeof entry.accountId === 'string' ? entry.accountId.trim() : '';
    const displayName = typeof entry.displayName === 'string' ? entry.displayName.trim() : '';
    if (!accountId || !displayName) continue;
    const avatarUrl = pickAvatarUrl(entry.avatarUrls);
    users.push({
      accountId,
      displayName,
      ...(avatarUrl ? { avatarUrl } : {}),
    });
    if (users.length >= 6) break;
  }
  return users;
}

const JIRA_DURATION_TOKEN_RE = /(\d+(?:\.\d+)?)\s*([wdhm])/gi;
const JIRA_DURATION_FULL_RE = /^\s*(?:\d+(?:\.\d+)?\s*[wdhm](?:\s+|$))+$/i;
const JIRA_STARTED_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{4}$/;

/**
 * Validates a Jira Cloud time duration string (e.g. "1h 30m", "45m", "1.5h", "2d", "1w 2d").
 * Rejects empty strings, unknown units, and zero-length durations.
 */
export function isValidJiraDuration(raw: string): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || !JIRA_DURATION_FULL_RE.test(trimmed)) {
    return false;
  }
  let total = 0;
  for (const match of trimmed.matchAll(JIRA_DURATION_TOKEN_RE)) {
    const num = Number.parseFloat(match[1]);
    if (!Number.isFinite(num) || num < 0) return false;
    total += num;
  }
  return total > 0;
}

/**
 * Formats a Date or ISO / datetime-local string into Jira Cloud's strict worklog
 * `started` timestamp format: `YYYY-MM-DDTHH:mm:ss.SSS+HHMM` (no colon in offset).
 */
export function formatJiraWorklogStarted(input: Date | string): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (JIRA_STARTED_RE.test(trimmed)) {
      return trimmed;
    }
  }
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid worklog start date.');
  }
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad2(Math.floor(absOffset / 60));
  const offsetMins = pad2(absOffset % 60);

  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}.${pad3(date.getMilliseconds())}` +
    `${sign}${offsetHours}${offsetMins}`
  );
}

export function normalizeJiraWorklog(
  wl: RawJiraWorklog,
  fallbackId = 'wl-0',
): IssueWorklogEntry {
  const avatarUrl = sanitizeHttpUrl(pickAvatarUrl(wl.author?.avatarUrls));
  const comment: AdfDoc | string | undefined = isAdfDoc(wl.comment)
    ? wl.comment
    : typeof wl.comment === 'string' && wl.comment.trim()
      ? wl.comment.trim()
      : undefined;
  const created = typeof wl.created === 'string' ? wl.created : '';
  const started = typeof wl.started === 'string' && wl.started ? wl.started : created;
  const updated = typeof wl.updated === 'string' && wl.updated ? wl.updated : undefined;
  return {
    id: String(wl.id ?? fallbackId),
    author: {
      ...(wl.author?.accountId ? { accountId: wl.author.accountId } : {}),
      displayName: wl.author?.displayName ?? 'Unknown',
      ...(avatarUrl ? { avatarUrl } : {}),
    },
    timeSpent:
      typeof wl.timeSpent === 'string' && wl.timeSpent.trim() ? wl.timeSpent.trim() : '-',
    timeSpentSeconds: typeof wl.timeSpentSeconds === 'number' ? wl.timeSpentSeconds : 0,
    started,
    created,
    ...(updated ? { updated } : {}),
    ...(comment ? { comment } : {}),
  };
}

export function normalizeTimeTracking(
  raw:
    | {
        originalEstimate?: string;
        remainingEstimate?: string;
        timeSpent?: string;
        originalEstimateSeconds?: number;
        remainingEstimateSeconds?: number;
        timeSpentSeconds?: number;
      }
    | undefined
    | null,
): IssueTimeTracking | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const originalEstimate =
    typeof raw.originalEstimate === 'string' && raw.originalEstimate.trim()
      ? raw.originalEstimate.trim()
      : undefined;
  const remainingEstimate =
    typeof raw.remainingEstimate === 'string' && raw.remainingEstimate.trim()
      ? raw.remainingEstimate.trim()
      : undefined;
  const timeSpent =
    typeof raw.timeSpent === 'string' && raw.timeSpent.trim() ? raw.timeSpent.trim() : undefined;
  const originalEstimateSeconds =
    typeof raw.originalEstimateSeconds === 'number' && Number.isFinite(raw.originalEstimateSeconds)
      ? raw.originalEstimateSeconds
      : undefined;
  const remainingEstimateSeconds =
    typeof raw.remainingEstimateSeconds === 'number' &&
    Number.isFinite(raw.remainingEstimateSeconds)
      ? raw.remainingEstimateSeconds
      : undefined;
  const timeSpentSeconds =
    typeof raw.timeSpentSeconds === 'number' && Number.isFinite(raw.timeSpentSeconds)
      ? raw.timeSpentSeconds
      : undefined;

  if (
    !originalEstimate &&
    !remainingEstimate &&
    !timeSpent &&
    originalEstimateSeconds === undefined &&
    remainingEstimateSeconds === undefined &&
    timeSpentSeconds === undefined
  ) {
    return undefined;
  }

  return {
    ...(originalEstimate ? { originalEstimate } : {}),
    ...(remainingEstimate ? { remainingEstimate } : {}),
    ...(timeSpent ? { timeSpent } : {}),
    ...(originalEstimateSeconds !== undefined ? { originalEstimateSeconds } : {}),
    ...(remainingEstimateSeconds !== undefined ? { remainingEstimateSeconds } : {}),
    ...(timeSpentSeconds !== undefined ? { timeSpentSeconds } : {}),
  };
}
