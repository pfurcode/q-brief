import { ApiError, type ApiErrorInfo } from '../../core/api/client.ts';
import { getSiteCredentials, getSyncConfig, updateLocalState } from '../../core/storage/repo.ts';
import type {
  ApiTokenCredentials,
  IssueSummary,
  LocalStorageSchema,
  SiteConfig,
  SyncStorageSchema,
} from '../../core/storage/schema.ts';

export const MAX_COMMENT_LENGTH = 32_768;

export function findCachedIssue(
  snapshots: LocalStorageSchema['snapshots'],
  issueKey: string,
): IssueSummary | null {
  for (const snapshot of Object.values(snapshots)) {
    const match = snapshot.issues.find((issue) => issue.key === issueKey);
    if (match) {
      return match;
    }
  }
  return null;
}

export function normalizeError(error: unknown): ApiErrorInfo {
  if (error instanceof ApiError) {
    return error.toInfo();
  }
  return {
    code: 'UNKNOWN',
    message: error instanceof Error ? error.message : 'Unexpected error.',
  };
}

export async function loadSiteContext(): Promise<
  | {
      ok: true;
      site: SiteConfig;
      credentials: ApiTokenCredentials | undefined;
      sync: SyncStorageSchema;
    }
  | { ok: false; error: ApiErrorInfo }
> {
  const sync = await getSyncConfig();
  const site = sync.site;
  if (!site) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Jira site is not configured.',
      },
    };
  }

  const credentials =
    site.authMode === 'api_token' ? await getSiteCredentials(site.id) : undefined;
  return { ok: true, site, credentials, sync };
}

export async function patchIssueInSnapshots(
  issueKey: string,
  updater: (issue: IssueSummary, currentUser: LocalStorageSchema['currentUser']) => IssueSummary,
): Promise<void> {
  await updateLocalState((prev) => {
    let changed = false;
    const nextSnapshots: LocalStorageSchema['snapshots'] = {};

    for (const [queueId, snapshot] of Object.entries(prev.snapshots)) {
      let snapshotChanged = false;
      const nextIssues = snapshot.issues.map((issue) => {
        if (issue.key !== issueKey) {
          return issue;
        }
        const updated = updater(issue, prev.currentUser);
        if (updated !== issue) {
          snapshotChanged = true;
        }
        return updated;
      });

      if (snapshotChanged) {
        changed = true;
        nextSnapshots[queueId] = {
          ...snapshot,
          issues: nextIssues,
        };
      } else {
        nextSnapshots[queueId] = snapshot;
      }
    }

    return changed ? { ...prev, snapshots: nextSnapshots } : prev;
  });
}
