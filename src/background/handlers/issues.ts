import { atlassianFetchImageDataUrl } from '../../core/api/client.ts';
import {
  getIssueChangelog,
  getIssueDetail,
  getIssueEditMetaFields,
  getIssuePermissions,
  getIssueWatchers,
  getIssueWorklogs,
  getPriorities,
  getTransitions,
  searchAssignableUsers,
  searchJql,
  searchMentionUsers,
  type IssueDetail,
} from '../../core/api/jira.ts';
import {
  fetchJsmQueueIssues,
  getIssueApprovals,
  getJsmRequestType,
  getRequestParticipants,
  getRequestSla,
} from '../../core/api/jsm.ts';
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
        const cachedForKey = findCachedIssue(local.snapshots, message.issueKey);
        const shouldEagerFetchApprovals = Boolean(
          (includeSla || cachedForKey?.isJsmRequest) && local.currentUser?.jsmAvailable !== false,
        );

        let resolvedAssets: Record<string, string> = {};
        let resolvedWorkspaceId: string | null = null;
        let assetsForbidden = false;

        const [
          rawDetail,
          slaResult,
          permissions,
          eagerApprovals,
          watchers,
          eagerParticipants,
          eagerRequestType,
        ] = await Promise.all([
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
          includeSla && shouldEagerFetchApprovals
            ? getRequestSla(site, message.issueKey, credentials).catch(() => ({
                isJsmRequest: false,
                slas: [],
              }))
            : Promise.resolve({ isJsmRequest: false, slas: [] }),
          getIssuePermissions(site, message.issueKey, credentials).catch(() => undefined),
          shouldEagerFetchApprovals
            ? getIssueApprovals(site, message.issueKey, credentials).catch(() => undefined)
            : Promise.resolve(undefined),
          getIssueWatchers(site, message.issueKey, credentials).catch(() => undefined),
          shouldEagerFetchApprovals
            ? getRequestParticipants(site, message.issueKey, credentials).catch(() => undefined)
            : Promise.resolve(undefined),
          shouldEagerFetchApprovals
            ? getJsmRequestType(site, message.issueKey, credentials).catch(() => undefined)
            : Promise.resolve(undefined),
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

        const isJsmRequest = Boolean(
          rawDetail.isJsmRequest ||
            slaResult.isJsmRequest ||
            slaResult.slas.length > 0 ||
            rawDetail.comments.some((c) => c.isInternal) ||
            (eagerApprovals && eagerApprovals.length > 0),
        );

        const approvals =
          eagerApprovals !== undefined
            ? eagerApprovals
            : isJsmRequest
              ? await getIssueApprovals(site, message.issueKey, credentials).catch(() => undefined)
              : undefined;

        const participants = isJsmRequest
          ? eagerParticipants !== undefined
            ? eagerParticipants
            : await getRequestParticipants(site, message.issueKey, credentials).catch(
                () => undefined,
              )
          : undefined;

        const requestType = isJsmRequest
          ? eagerRequestType !== undefined
            ? eagerRequestType
            : !shouldEagerFetchApprovals
              ? await getJsmRequestType(site, message.issueKey, credentials).catch(() => undefined)
              : undefined
          : undefined;

        const detail: IssueDetail = {
          ...rawDetail,
          slas: slaResult.slas,
          ...(approvals !== undefined ? { approvals } : {}),
          ...(permissions ? { permissions } : {}),
          ...(watchers !== undefined ? { watchers } : {}),
          ...(participants !== undefined ? { participants } : {}),
          ...(requestType ? { requestType } : {}),
          isJsmRequest,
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
        const MAX_CACHED_ISSUES_PER_QUEUE = 2000;
        if (
          !queue ||
          !snapshot?.nextPageToken ||
          snapshot.issues.length >= MAX_CACHED_ISSUES_PER_QUEUE
        ) {
          return { ok: true, data: { added: 0, hasMore: false } };
        }
        let resolvedAssets: Record<string, string> = {};
        let resolvedWorkspaceId: string | null = null;
        let fetchedIssues: typeof snapshot.issues = [];
        let candidateNextToken: string | undefined;
        let updatedTotalCount = snapshot.totalCount;

        if (queue.kind === 'jsm_queue') {
          if (!queue.serviceDeskId || !queue.jsmQueueId) {
            return { ok: true, data: { added: 0, hasMore: false } };
          }
          const parsedStart = Number.parseInt(snapshot.nextPageToken, 10);
          const start =
            Number.isFinite(parsedStart) && parsedStart >= 0
              ? parsedStart
              : snapshot.issues.length;
          const page = await fetchJsmQueueIssues(ctx.site, queue.serviceDeskId, queue.jsmQueueId, {
            start,
            limit: 50,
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
          fetchedIssues = page.issues;
          updatedTotalCount = Math.max(snapshot.totalCount, page.totalCount);
          candidateNextToken =
            !page.isLastPage && page.issues.length > 0
              ? String(start + page.issues.length)
              : undefined;
        } else if (queue.kind === 'jql' && queue.jql) {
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
          fetchedIssues = page.issues;
          candidateNextToken = page.isLast ? undefined : page.nextPageToken;
        } else {
          return { ok: true, data: { added: 0, hasMore: false } };
        }

        let addedCount = 0;
        let finalHasMore = false;
        await updateLocalState((prev) => {
          const cur = prev.snapshots[message.queueId];
          if (
            !cur ||
            cur.fetchedAt !== snapshot.fetchedAt ||
            cur.nextPageToken !== snapshot.nextPageToken
          ) {
            return prev;
          }
          const existingKeys = new Set(cur.issues.map((i) => i.key));
          const remainingCapacity = Math.max(0, MAX_CACHED_ISSUES_PER_QUEUE - cur.issues.length);
          const fresh = fetchedIssues
            .filter((i) => !existingKeys.has(i.key))
            .slice(0, remainingCapacity);
          const reachedCap = cur.issues.length + fresh.length >= MAX_CACHED_ISSUES_PER_QUEUE;
          const nextToken = reachedCap ? undefined : candidateNextToken;
          addedCount = fresh.length;
          finalHasMore = Boolean(nextToken);
          const mergedIssues = [...cur.issues, ...fresh];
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
                totalCount: Math.max(updatedTotalCount, mergedIssues.length),
                issues: mergedIssues,
                nextPageToken: nextToken,
              },
            },
          };
        });
        return {
          ok: true,
          data: {
            added: addedCount,
            hasMore: finalHasMore,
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
