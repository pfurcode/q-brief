import { atlassianFetchImageDataUrl } from '../../core/api/client.ts';
import {
  getIssueChangelog,
  getIssueDetail,
  getIssueEditMetaFields,
  getIssuePermissions,
  getIssueWorklogs,
  getPriorities,
  getTransitions,
  searchAssignableUsers,
  searchJql,
  searchMentionUsers,
  type IssueDetail,
} from '../../core/api/jira.ts';
import { getIssueApprovals, getRequestSla } from '../../core/api/jsm.ts';
import type { RuntimeMessage, RuntimeResponse } from '../../core/messaging/protocol.ts';
import { mergeProjectAvatars } from '../../core/storage/projectAvatars.ts';
import {
  getLocalState,
  getSiteCredentials,
  getSyncConfig,
  updateLocalState,
} from '../../core/storage/repo.ts';
import { mergeAssetLabels } from '../../core/storage/schema.ts';
import {
  findCachedIssue,
  loadSiteContext,
  normalizeError,
  patchIssueInSnapshots,
} from './context.ts';

export type IssuesReadMessage = Extract<
  RuntimeMessage,
  | { type: 'FETCH_ISSUE_DETAIL' }
  | { type: 'FETCH_ATTACHMENT_PREVIEW' }
  | { type: 'FETCH_ISSUE_ACTIVITY' }
  | { type: 'SEARCH_USERS' }
  | { type: 'SEARCH_ASSIGNABLE_USERS' }
  | { type: 'GET_PRIORITIES' }
  | { type: 'LOAD_MORE_QUEUE' }
  | { type: 'GET_TRANSITIONS' }
  | { type: 'GET_EDIT_FIELDS' }
>;

export async function handleIssuesReadMessage(
  message: IssuesReadMessage,
): Promise<RuntimeResponse<unknown>> {
  switch (message.type) {
    case 'FETCH_ISSUE_DETAIL': {
      try {
        const [sync, local] = await Promise.all([getSyncConfig(), getLocalState()]);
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
        const includeSla = message.includeSla !== false;

        let resolvedAssets: Record<string, string> = {};
        let resolvedWorkspaceId: string | null = null;
        let assetsForbidden = false;

        const [rawDetail, slaResult, permissions] = await Promise.all([
          getIssueDetail(site, message.issueKey, credentials, undefined, {
            customFields: sync.customFields,
            assetLabels: local.assetLabels,
            cachedWorkspaceId: local.assetsWorkspaceId,
            onResolvedAssets: (resolved, workspaceId, forbidden) => {
              resolvedAssets = { ...resolvedAssets, ...resolved };
              if (workspaceId) {
                resolvedWorkspaceId = workspaceId;
              }
              if (forbidden) {
                assetsForbidden = true;
              }
            },
          }),
          includeSla
            ? getRequestSla(site, message.issueKey, credentials).catch(() => ({
                isJsmRequest: false,
                slas: [],
              }))
            : Promise.resolve({ isJsmRequest: false, slas: [] }),
          getIssuePermissions(site, message.issueKey, credentials).catch(() => undefined),
        ]);

        const hasResolvedAssets = Object.keys(resolvedAssets).length > 0;
        if (
          hasResolvedAssets ||
          assetsForbidden ||
          (resolvedWorkspaceId && resolvedWorkspaceId !== local.assetsWorkspaceId)
        ) {
          void updateLocalState((prev) => ({
            ...prev,
            ...(hasResolvedAssets
              ? {
                  assetLabels: mergeAssetLabels(prev.assetLabels, resolvedAssets),
                  assetsLookupForbidden: false,
                }
              : assetsForbidden
                ? { assetsLookupForbidden: true }
                : {}),
            ...(resolvedWorkspaceId && resolvedWorkspaceId !== prev.assetsWorkspaceId
              ? { assetsWorkspaceId: resolvedWorkspaceId }
              : {}),
          }));
        }

        if (rawDetail.projectKey && rawDetail.projectAvatarUrl) {
          void mergeProjectAvatars(site.id, {
            [rawDetail.projectKey]: rawDetail.projectAvatarUrl,
          });
        }

        const cachedForKey = findCachedIssue(local.snapshots, message.issueKey);
        const needsIssueTypePatch = Boolean(
          rawDetail.issueType?.iconUrl &&
            cachedForKey &&
            (cachedForKey.issueType.iconUrl !== rawDetail.issueType.iconUrl ||
              cachedForKey.issueType.name !== rawDetail.issueType.name),
        );
        const needsProjectPatch = Boolean(
          cachedForKey &&
            ((rawDetail.projectAvatarUrl &&
              cachedForKey.projectAvatarUrl !== rawDetail.projectAvatarUrl) ||
              (rawDetail.projectName && cachedForKey.projectName !== rawDetail.projectName)),
        );
        if (needsIssueTypePatch || needsProjectPatch) {
          void patchIssueInSnapshots(message.issueKey, (issue) => ({
            ...issue,
            ...(needsIssueTypePatch ? { issueType: rawDetail.issueType } : {}),
            ...(rawDetail.projectName ? { projectName: rawDetail.projectName } : {}),
            ...(rawDetail.projectAvatarUrl ? { projectAvatarUrl: rawDetail.projectAvatarUrl } : {}),
          }));
        }

        const detail: IssueDetail = {
          ...rawDetail,
          slas: slaResult.slas,
          ...(permissions ? { permissions } : {}),
          isJsmRequest: Boolean(
            rawDetail.isJsmRequest ||
              slaResult.isJsmRequest ||
              slaResult.slas.length > 0 ||
              rawDetail.comments.some((c) => c.isInternal),
          ),
        };

        return { ok: true, data: detail };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'FETCH_ATTACHMENT_PREVIEW': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const dataUrl = await atlassianFetchImageDataUrl({
          site: ctx.site,
          credentials: ctx.credentials,
          url: message.url,
          fallbackMimeType: message.mimeType,
        });
        return { ok: true, data: { dataUrl } };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'FETCH_ISSUE_ACTIVITY': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const wantHistory = message.kind === 'history' || message.kind === 'all';
        const wantWorklog = message.kind === 'worklog' || message.kind === 'all';
        const wantApprovals =
          message.kind === 'approvals' ||
          (message.kind === 'all' && Boolean(message.includeApprovals));

        const [history, worklogs, approvals] = await Promise.all([
          wantHistory
            ? getIssueChangelog(ctx.site, message.issueKey, ctx.credentials)
            : Promise.resolve(undefined),
          wantWorklog
            ? getIssueWorklogs(ctx.site, message.issueKey, ctx.credentials)
            : Promise.resolve(undefined),
          wantApprovals
            ? getIssueApprovals(ctx.site, message.issueKey, ctx.credentials)
            : Promise.resolve(undefined),
        ]);

        return {
          ok: true,
          data: {
            ...(history !== undefined ? { history } : {}),
            ...(worklogs !== undefined ? { worklogs } : {}),
            ...(approvals !== undefined ? { approvals } : {}),
          },
        };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'SEARCH_USERS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const query = typeof message.query === 'string' ? message.query.slice(0, 100) : '';
        const users = await searchMentionUsers(ctx.site, message.issueKey, query, ctx.credentials);
        return { ok: true, data: users };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'SEARCH_ASSIGNABLE_USERS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const query = typeof message.query === 'string' ? message.query.slice(0, 100) : '';
        const users = await searchAssignableUsers(
          ctx.site,
          message.issueKey,
          query,
          ctx.credentials,
        );
        return { ok: true, data: users };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'GET_PRIORITIES': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const priorities = await getPriorities(ctx.site, ctx.credentials);
        return { ok: true, data: priorities };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'LOAD_MORE_QUEUE': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const sync = ctx.sync;
        const local = await getLocalState();
        const queue = sync.queues.find((q) => q.id === message.queueId);
        const snapshot = local.snapshots[message.queueId];
        const MAX_CACHED_ISSUES_PER_QUEUE = 250;
        if (
          !queue ||
          queue.kind !== 'jql' ||
          !queue.jql ||
          !snapshot?.nextPageToken ||
          snapshot.issues.length >= MAX_CACHED_ISSUES_PER_QUEUE
        ) {
          return { ok: true, data: { added: 0, hasMore: false } };
        }
        let resolvedAssets: Record<string, string> = {};
        let resolvedWorkspaceId: string | null = null;
        const page = await searchJql(ctx.site, queue.jql, {
          maxResults: 50,
          nextPageToken: snapshot.nextPageToken,
          credentials: ctx.credentials,
          customFields: sync.customFields,
          assetLabels: local.assetLabels,
          cachedWorkspaceId: local.assetsWorkspaceId,
          onResolvedAssets: (resolved, workspaceId) => {
            resolvedAssets = { ...resolvedAssets, ...resolved };
            if (workspaceId) {
              resolvedWorkspaceId = workspaceId;
            }
          },
        });
        const existingKeys = new Set(snapshot.issues.map((i) => i.key));
        const remainingCapacity = Math.max(0, MAX_CACHED_ISSUES_PER_QUEUE - snapshot.issues.length);
        const fresh = page.issues
          .filter((i) => !existingKeys.has(i.key))
          .slice(0, remainingCapacity);
        const reachedCap = snapshot.issues.length + fresh.length >= MAX_CACHED_ISSUES_PER_QUEUE;
        const nextToken = reachedCap || page.isLast ? undefined : page.nextPageToken;
        await updateLocalState((prev) => {
          const cur = prev.snapshots[message.queueId];
          if (!cur) return prev;
          return {
            ...prev,
            ...(Object.keys(resolvedAssets).length > 0
              ? { assetLabels: mergeAssetLabels(prev.assetLabels, resolvedAssets) }
              : {}),
            ...(resolvedWorkspaceId && resolvedWorkspaceId !== prev.assetsWorkspaceId
              ? { assetsWorkspaceId: resolvedWorkspaceId }
              : {}),
            snapshots: {
              ...prev.snapshots,
              [message.queueId]: {
                ...cur,
                issues: [...cur.issues, ...fresh],
                nextPageToken: nextToken,
              },
            },
          };
        });
        return {
          ok: true,
          data: {
            added: fresh.length,
            hasMore: Boolean(nextToken),
          },
        };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'GET_TRANSITIONS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }

        const transitions = await getTransitions(ctx.site, message.issueKey, ctx.credentials);
        return { ok: true, data: transitions };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'GET_EDIT_FIELDS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }

        const fields = await getIssueEditMetaFields(ctx.site, message.issueKey, ctx.credentials);
        return { ok: true, data: fields };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }
  }
}
