import type { AdfDoc } from '../../adf/types.ts';
import type {
  ApiTokenCredentials,
  CustomFieldConfig,
  IssueSummary,
  SpaceConfig,
} from '../../storage/schema.ts';
import type { IssueCustomFieldValue } from '../customFields.ts';
import type { IssueApprovalEntry, SlaMetric } from '../jsm.ts';

export const SEARCH_FIELDS = [
  'summary',
  'status',
  'priority',
  'assignee',
  'issuetype',
  'updated',
  'created',
  'project',
] as const;

export const ISSUE_DETAIL_FIELDS = [
  'summary',
  'description',
  'status',
  'priority',
  'assignee',
  'reporter',
  'issuetype',
  'comment',
  'created',
  'updated',
  'duedate',
  'project',
  'labels',
  'parent',
  'subtasks',
  'issuelinks',
  'attachment',
  'timetracking',
].join(',');

export interface RawJiraUser {
  accountId: string;
  displayName: string;
  emailAddress?: string;
  avatarUrls?: Record<string, string>;
  accountType?: string;
  active?: boolean;
}

export interface MentionUser {
  accountId: string;
  displayName: string;
  avatarUrl?: string;
}

export interface RawJiraIssue {
  id: string;
  key: string;
  fields: {
    summary?: string;
    issuetype?: {
      name?: string;
      iconUrl?: string;
    };
    status?: {
      id?: string;
      name?: string;
      statusCategory?: {
        key?: string;
      };
    };
    priority?: {
      id?: string;
      name?: string;
      iconUrl?: string;
    } | null;
    assignee?: RawJiraUser | null;
    project?: {
      key?: string;
      name?: string;
      projectTypeKey?: string;
      avatarUrls?: Record<string, string>;
    };
    updated?: string;
    created?: string;
    [key: string]: unknown;
  };
}

export interface RawSearchJqlResponse {
  issues?: RawJiraIssue[];
  nextPageToken?: string;
  isLast?: boolean;
}

export interface RawApproximateCountResponse {
  count: number;
}

export interface NormalizeIssueOptions {
  customFields?: readonly CustomFieldConfig[];
  assetLabels?: Record<string, string>;
}

export interface SearchJqlOptions {
  maxResults?: number;
  nextPageToken?: string;
  credentials?: ApiTokenCredentials;
  fetchImpl?: typeof fetch;
  customFields?: readonly CustomFieldConfig[];
  assetLabels?: Record<string, string>;
  cachedWorkspaceId?: string | null;
  onResolvedAssets?: (
    resolved: Record<string, string>,
    workspaceId: string | null,
    forbidden?: boolean,
  ) => void;
}

export interface SearchJqlResult {
  issues: IssueSummary[];
  nextPageToken?: string;
  isLast?: boolean;
}

export interface IssueComment {
  id: string;
  author: {
    accountId?: string;
    displayName: string;
    avatarUrl?: string;
  };
  body: AdfDoc | string;
  created: string;
  updated: string;
  isInternal: boolean;
}

export interface IssueWatchers {
  watchCount: number;
  isWatching: boolean;
}

export interface IssuePermissions {
  canComment: boolean;
  canAssign: boolean;
  canTransition: boolean;
  canEdit: boolean;
  canAttach?: boolean;
  canEditOwnComments?: boolean;
  canEditAllComments?: boolean;
  canDeleteOwnComments?: boolean;
  canDeleteAllComments?: boolean;
  canLogWork?: boolean;
  canEditOwnWorklogs?: boolean;
  canEditAllWorklogs?: boolean;
  canDeleteOwnWorklogs?: boolean;
  canDeleteAllWorklogs?: boolean;
}

export interface IssueTimeTracking {
  originalEstimate?: string;
  remainingEstimate?: string;
  timeSpent?: string;
  originalEstimateSeconds?: number;
  remainingEstimateSeconds?: number;
  timeSpentSeconds?: number;
}

export interface JiraPriority {
  id: string;
  name: string;
  iconUrl?: string;
}

export interface LinkedIssueRef {
  key: string;
  summary: string;
  status?: {
    name: string;
    categoryKey: IssueSummary['status']['categoryKey'];
  };
  issueType?: {
    name: string;
    iconUrl?: string;
  };
  priority?: {
    name: string;
    iconUrl?: string;
  };
  assignee?: {
    accountId?: string;
    displayName: string;
    avatarUrl?: string;
  } | null;
  updated?: string;
}

export interface IssueLinkEntry {
  id: string;
  relation: string;
  direction?: 'outward' | 'inward';
  typeName?: string;
  issue: LinkedIssueRef;
}

export interface IssueAttachment {
  id: string;
  filename: string;
  size: number;
  mimeType?: string;
  contentUrl?: string;
  thumbnailUrl?: string;
  created?: string;
}

export interface JiraFilter {
  id: string;
  name: string;
  jql: string;
  description?: string;
}

export type JiraSpace = Omit<SpaceConfig, 'enabled'>;

export interface IssueDetail extends Omit<IssueSummary, 'customFields'> {
  description: AdfDoc | string | null;
  dueDate?: string | null;
  requestType?: string;
  reporter?: {
    accountId: string;
    displayName: string;
    avatarUrl?: string;
  } | null;
  labels: string[];
  comments: IssueComment[];
  commentTotal?: number;
  parent?: LinkedIssueRef | null;
  subtasks?: LinkedIssueRef[];
  childIssues?: LinkedIssueRef[];
  linkedIssues?: IssueLinkEntry[];
  attachments?: IssueAttachment[];
  slas?: SlaMetric[];
  approvals?: IssueApprovalEntry[];
  permissions?: IssuePermissions;
  watchers?: IssueWatchers;
  participants?: MentionUser[];
  customFields?: IssueCustomFieldValue[];
  timeTracking?: IssueTimeTracking;
}

export interface TransitionAllowedValue {
  id: string;
  label: string;
}

export interface TransitionRequiredField {
  key: string;
  name: string;
  kind: 'select' | 'multiselect' | 'text' | 'textarea' | 'number' | 'date' | 'unsupported';
  schemaType?: string;
  valueFormat?: 'id' | 'name' | 'value';
  allowedValues?: TransitionAllowedValue[];
  /** True when the field must be saved via PUT /issue/{key} before POST /transitions. */
  viaEdit?: boolean;
}

export interface IssueTransition {
  id: string;
  name: string;
  to: {
    id: string;
    name: string;
    categoryKey: IssueSummary['status']['categoryKey'];
  };
  hasScreen?: boolean;
  requiredFields?: TransitionRequiredField[];
  /** Non-required fields present on the transition screen (used when a workflow validator requires them). */
  screenFields?: TransitionRequiredField[];
}

export interface RawJiraComment {
  id?: string | number;
  author?: {
    accountId?: string;
    displayName?: string;
    avatarUrls?: Record<string, string>;
  };
  body?: unknown;
  created?: string;
  updated?: string;
  jsdPublic?: boolean;
}

export interface RawAllowedValue {
  id?: string | number;
  name?: string;
  value?: string;
}

export interface RawTransitionFieldMeta {
  required?: boolean;
  hasDefaultValue?: boolean;
  name?: string;
  schema?: {
    type?: string;
    items?: string;
    system?: string;
    custom?: string;
  };
  allowedValues?: RawAllowedValue[];
}

export interface RawJiraTransition {
  id?: string | number;
  name?: string;
  hasScreen?: boolean;
  to?: {
    id?: string | number;
    name?: string;
    statusCategory?: {
      key?: string;
    };
  };
  fields?: Record<string, RawTransitionFieldMeta>;
}

export interface RawTransitionsResponse {
  transitions?: RawJiraTransition[];
}

export interface RawMyPermissionsResponse {
  permissions?: Record<string, { havePermission?: boolean }>;
}

export interface RawLinkedIssue {
  key?: string;
  fields?: {
    summary?: string;
    status?: {
      name?: string;
      statusCategory?: { key?: string };
    };
    issuetype?: {
      name?: string;
      iconUrl?: string;
    };
    priority?: {
      name?: string;
      iconUrl?: string;
    } | null;
    assignee?: {
      accountId?: string;
      displayName?: string;
      avatarUrls?: Record<string, string>;
    } | null;
    updated?: string;
  };
}

export interface RawIssueLink {
  id?: string | number;
  type?: {
    name?: string;
    inward?: string;
    outward?: string;
  };
  inwardIssue?: RawLinkedIssue;
  outwardIssue?: RawLinkedIssue;
}

export interface RawAttachment {
  id?: string | number;
  filename?: string;
  size?: number;
  mimeType?: string;
  content?: string;
  thumbnail?: string;
  created?: string;
}

export interface RawJiraIssueDetail extends RawJiraIssue {
  fields: RawJiraIssue['fields'] & {
    description?: unknown;
    duedate?: string | null;
    reporter?: RawJiraUser | null;
    labels?: unknown;
    comment?: {
      comments?: RawJiraComment[];
      total?: number;
    };
    parent?: RawLinkedIssue | null;
    subtasks?: RawLinkedIssue[];
    issuelinks?: RawIssueLink[];
    attachment?: RawAttachment[];
    timetracking?: {
      originalEstimate?: string;
      remainingEstimate?: string;
      timeSpent?: string;
      originalEstimateSeconds?: number;
      remainingEstimateSeconds?: number;
      timeSpentSeconds?: number;
    };
  };
}

export interface GetIssueDetailOptions {
  customFields?: readonly CustomFieldConfig[];
  assetLabels?: Record<string, string>;
  cachedWorkspaceId?: string | null;
  /** Enrich parent, subtasks, and linked issues with assignee & updated via batch JQL (default true). */
  enrichRelatedIssues?: boolean;
  onResolvedAssets?: (
    resolved: Record<string, string>,
    workspaceId: string | null,
    forbidden?: boolean,
  ) => void;
}

export interface SiteBrandingResult {
  logoUrl: string | null;
  siteTitle?: string;
}

export interface IssueHistoryItem {
  field: string;
  fromString?: string;
  toString?: string;
}

export interface IssueHistoryEntry {
  id: string;
  author: {
    accountId?: string;
    displayName: string;
    avatarUrl?: string;
  };
  created: string;
  items: IssueHistoryItem[];
}

export interface RawJiraWorklog {
  id?: string | number;
  author?: RawJiraUser;
  timeSpent?: string;
  timeSpentSeconds?: number;
  started?: string;
  created?: string;
  updated?: string;
  comment?: unknown;
}

export interface IssueWorklogEntry {
  id: string;
  author: {
    accountId?: string;
    displayName: string;
    avatarUrl?: string;
  };
  timeSpent: string;
  timeSpentSeconds: number;
  started: string;
  created: string;
  updated?: string;
  comment?: AdfDoc | string;
}

export type WorklogAdjustEstimate = 'auto' | 'leave' | 'new' | 'manual';

export interface WorklogInput {
  timeSpent: string;
  started?: string;
  commentText?: string;
  adjustEstimate?: WorklogAdjustEstimate;
  newEstimate?: string;
  reduceBy?: string;
}
