import type { AdfMentionRef } from '../adf/builder.ts';
import type { ApiErrorInfo } from '../api/client.ts';
import type { WorklogAdjustEstimate } from '../api/jira.ts';
import type { ApiTokenCredentials, SiteConfig } from '../storage/schema.ts';

export type RuntimeMessage =
  | { type: 'POLL_NOW'; queueId?: string }
  | { type: 'TEST_CONNECTION'; site: SiteConfig; credentials?: ApiTokenCredentials }
  | { type: 'DISCOVER_JSM_QUEUES'; siteId: string }
  | { type: 'DISCOVER_FAVOURITE_FILTERS'; siteId?: string }
  | { type: 'DISCOVER_SPACES'; siteId?: string }
  | { type: 'GET_SITE_BRANDING'; force?: boolean }
  | { type: 'DISCOVER_CUSTOM_FIELDS'; siteId?: string }
  | { type: 'DISCOVER_ISSUE_CUSTOM_FIELDS'; issueKey: string }
  | { type: 'SYNC_ASSETS_FIELDS'; fieldIds?: string[] }
  | {
      type: 'UPDATE_CUSTOM_FIELD';
      issueKey: string;
      fieldId: string;
      kind: 'assets' | 'text' | 'number' | 'date' | 'select' | 'multiselect' | 'other';
      /** For Assets: array of objectIds (empty = clear). For others: raw Jira payload. */
      value: unknown;
      assetObjectIds?: string[];
    }
  | { type: 'FETCH_ISSUE_DETAIL'; issueKey: string; includeSla?: boolean }
  | {
      type: 'POST_COMMENT';
      issueKey: string;
      bodyText: string;
      isJsm: boolean;
      isPublic: boolean;
      mentions?: AdfMentionRef[];
    }
  | {
      type: 'UPDATE_COMMENT';
      issueKey: string;
      commentId: string;
      bodyText: string;
      mentions?: AdfMentionRef[];
    }
  | {
      type: 'DELETE_COMMENT';
      issueKey: string;
      commentId: string;
    }
  | {
      type: 'ADD_WORKLOG';
      issueKey: string;
      timeSpent: string;
      started?: string;
      commentText?: string;
      adjustEstimate?: WorklogAdjustEstimate;
      newEstimate?: string;
      reduceBy?: string;
    }
  | {
      type: 'UPDATE_WORKLOG';
      issueKey: string;
      worklogId: string;
      timeSpent: string;
      started?: string;
      commentText?: string;
      adjustEstimate?: WorklogAdjustEstimate;
      newEstimate?: string;
      reduceBy?: string;
    }
  | {
      type: 'DELETE_WORKLOG';
      issueKey: string;
      worklogId: string;
    }
  | {
      type: 'FETCH_ATTACHMENT_PREVIEW';
      url: string;
      mimeType?: string;
    }
  | { type: 'SEARCH_USERS'; issueKey: string; query: string }
  | { type: 'SEARCH_ASSIGNABLE_USERS'; issueKey: string; query: string }
  | { type: 'GET_PRIORITIES' }
  | {
      type: 'UPDATE_ISSUE_FIELDS';
      issueKey: string;
      priority?: { id: string; name?: string; iconUrl?: string };
      labels?: string[];
      dueDate?: string | null;
    }
  | { type: 'LOAD_MORE_QUEUE'; queueId: string }
  | { type: 'GET_TRANSITIONS'; issueKey: string }
  | { type: 'GET_EDIT_FIELDS'; issueKey: string }
  | {
      type: 'TRANSITION_ISSUE';
      issueKey: string;
      transitionId: string;
      fields?: Record<string, unknown>;
      editFields?: Record<string, unknown>;
    }
  | {
      type: 'ASSIGN_ISSUE';
      issueKey: string;
      accountId: string | null;
      assignee?: { accountId: string; displayName: string; avatarUrl?: string };
    }
  | { type: 'MARK_READ'; issueKeys: string[] }
  | {
      type: 'FETCH_ISSUE_ACTIVITY';
      issueKey: string;
      kind: 'history' | 'worklog' | 'approvals' | 'all';
      includeApprovals?: boolean;
    }
  | {
      type: 'ANSWER_APPROVAL';
      issueKey: string;
      approvalId: string;
      decision: 'approve' | 'decline';
    }
  | { type: 'TOGGLE_WATCH'; issueKey: string; watch: boolean }
  | { type: 'ADD_JSM_PARTICIPANT'; issueKey: string; accountId: string }
  | { type: 'REMOVE_JSM_PARTICIPANT'; issueKey: string; accountId: string }
  | {
      type: 'UPLOAD_ATTACHMENT';
      issueKey: string;
      filename: string;
      mimeType: string;
      dataBase64: string;
    }
  | { type: 'MARK_ALL_READ'; queueId?: string }
  | { type: 'SYNC_ALARM' }
  | { type: 'CLEAR_AUTH_ERROR' };

export type RuntimeResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: ApiErrorInfo };
