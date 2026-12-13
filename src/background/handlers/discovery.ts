import {
  discoverCustomFields,
  discoverCustomFieldsFromIssue,
  syncAssetsForFields,
} from '../../core/api/customFields.ts';
import {
  discoverSpaces,
  getFavouriteFilters,
  getMyself,
  getSiteBranding,
} from '../../core/api/jira.ts';
import { discoverJsmQueues, listServiceDesks } from '../../core/api/jsm.ts';
import type { RuntimeMessage, RuntimeResponse } from '../../core/messaging/protocol.ts';
import { mergeProjectAvatars } from '../../core/storage/projectAvatars.ts';
import {
  getLocalState,
  getSiteCredentials,
  getSyncConfig,
  updateLocalState,
} from '../../core/storage/repo.ts';
import { mergeAssetLabels, mergeFieldAssetIds } from '../../core/storage/schema.ts';
import {
  getCachedSiteBranding,
  isSiteBrandingFresh,
  setCachedSiteBranding,
  type SiteBranding,
} from '../../core/storage/siteBranding.ts';
import { applyBadge } from '../badge.ts';
import { loadSiteContext, normalizeError } from './context.ts';

export type DiscoveryMessage = Extract<
  RuntimeMessage,
  | { type: 'TEST_CONNECTION' }
  | { type: 'DISCOVER_JSM_QUEUES' }
  | { type: 'DISCOVER_FAVOURITE_FILTERS' }
  | { type: 'DISCOVER_SPACES' }
  | { type: 'GET_SITE_BRANDING' }
  | { type: 'DISCOVER_CUSTOM_FIELDS' }
  | { type: 'DISCOVER_ISSUE_CUSTOM_FIELDS' }
  | { type: 'SYNC_ASSETS_FIELDS' }
>;

export async function handleDiscoveryMessage(
  message: DiscoveryMessage,
): Promise<RuntimeResponse<unknown>> {
  switch (message.type) {
    case 'TEST_CONNECTION': {
      try {
        const myself = await getMyself(message.site, message.credentials);
        let jsmAvailable = false;
        try {
          const jsmProbe = await listServiceDesks(message.site, message.credentials);
          jsmAvailable = jsmProbe.available;
        } catch {
          jsmAvailable = false;
        }
        const user = { ...myself, jsmAvailable };

        const sync = await getSyncConfig();
        const isSameSite =
          sync.site !== null &&
          (sync.site.id === message.site.id || sync.site.baseUrl === message.site.baseUrl);

        const updatedLocal = await updateLocalState((prev) => {
          const shouldClearAuth = isSameSite && prev.syncState.status === 'auth_required';
          return {
            ...prev,
            currentUser: user,
            syncState: shouldClearAuth
              ? {
                  status: 'idle',
                  lastSyncAt: prev.syncState.lastSyncAt,
                  backoffUntil: null,
                  consecutiveErrors: 0,
                }
              : prev.syncState,
          };
        });

        await applyBadge(sync, updatedLocal);
        return { ok: true, data: user };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'DISCOVER_JSM_QUEUES': {
      try {
        const sync = await getSyncConfig();
        const site = sync.site;
        if (!site || (message.siteId && site.id !== message.siteId)) {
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
        const result = await discoverJsmQueues(site, credentials);

        await updateLocalState((prev) => {
          if (!prev.currentUser) {
            return prev;
          }
          return {
            ...prev,
            currentUser: {
              ...prev.currentUser,
              jsmAvailable: result.available,
            },
          };
        });

        return { ok: true, data: result };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'DISCOVER_FAVOURITE_FILTERS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        if (message.siteId && ctx.site.id !== message.siteId) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Jira site is not configured.',
            },
          };
        }
        const filters = await getFavouriteFilters(ctx.site, ctx.credentials);
        return { ok: true, data: filters };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'DISCOVER_SPACES': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        if (message.siteId && ctx.site.id !== message.siteId) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Jira site is not configured.',
            },
          };
        }
        const spaces = await discoverSpaces(ctx.site, ctx.credentials);
        const discoveredAvatars: Record<string, string> = {};
        for (const space of spaces) {
          if (space.avatarUrl) {
            discoveredAvatars[space.key] = space.avatarUrl;
          }
        }
        if (Object.keys(discoveredAvatars).length > 0) {
          void mergeProjectAvatars(ctx.site.id, discoveredAvatars);
        }
        return { ok: true, data: spaces };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'GET_SITE_BRANDING': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        if (!message.force) {
          const cached = await getCachedSiteBranding(ctx.site.id, ctx.site.baseUrl);
          if (isSiteBrandingFresh(cached, ctx.site.id, ctx.site.baseUrl)) {
            return { ok: true, data: cached };
          }
        }
        const result = await getSiteBranding(ctx.site, ctx.credentials);
        const branding: SiteBranding = {
          siteId: ctx.site.id,
          baseUrl: ctx.site.baseUrl,
          logoUrl: result.logoUrl,
          ...(result.siteTitle ? { siteTitle: result.siteTitle } : {}),
          fetchedAt: Date.now(),
        };
        await setCachedSiteBranding(branding);
        return { ok: true, data: branding };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'DISCOVER_CUSTOM_FIELDS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        if (message.siteId && ctx.site.id !== message.siteId) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Jira site is not configured.',
            },
          };
        }
        const fields = await discoverCustomFields(ctx.site, ctx.credentials);
        return { ok: true, data: fields };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'DISCOVER_ISSUE_CUSTOM_FIELDS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const fields = await discoverCustomFieldsFromIssue(
          ctx.site,
          message.issueKey,
          ctx.credentials,
        );
        return { ok: true, data: fields };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'SYNC_ASSETS_FIELDS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const sync = ctx.sync;
        const local = await getLocalState();
        const targetFieldIds =
          Array.isArray(message.fieldIds) && message.fieldIds.length > 0
            ? message.fieldIds
            : (sync.customFields ?? [])
                .filter((f) => f.enabled && f.kind === 'assets')
                .map((f) => f.id);

        if (targetFieldIds.length === 0) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'No enabled Assets custom fields configured to sync.',
            },
          };
        }

        const result = await syncAssetsForFields(ctx.site, targetFieldIds, local.assetLabels, {
          credentials: ctx.credentials,
          cachedWorkspaceId: local.assetsWorkspaceId,
        });

        const resolvedCount = Object.keys(result.resolved).length;
        const mergedLabels = mergeAssetLabels(local.assetLabels, result.resolved);
        // Only persist per-field IDs that have a readable label (avoid filling pickers with raw #12345 on 403)
        const labeledFieldAssetIds: Record<string, string[]> = {};
        for (const [fId, ids] of Object.entries(result.fieldAssetIds)) {
          const withLabels = ids.filter((objId) => Boolean(mergedLabels[objId]));
          if (withLabels.length > 0) {
            labeledFieldAssetIds[fId] = withLabels;
          }
        }

        await updateLocalState((prev) => ({
          ...prev,
          assetLabels: mergeAssetLabels(prev.assetLabels, result.resolved),
          ...(Object.keys(labeledFieldAssetIds).length > 0
            ? { fieldAssetIds: mergeFieldAssetIds(prev.fieldAssetIds, labeledFieldAssetIds) }
            : {}),
          ...(result.workspaceId ? { assetsWorkspaceId: result.workspaceId } : {}),
          assetsLookupForbidden: result.forbidden && resolvedCount === 0,
        }));

        return {
          ok: true,
          data: {
            resolvedCount,
            totalLabels: Object.keys(mergedLabels).length,
            scannedFields: result.scannedFields,
            forbidden: result.forbidden,
          },
        };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }
  }
}
