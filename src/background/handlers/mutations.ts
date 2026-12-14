import type { AdfMentionRef } from '../../core/adf/builder.ts';
import { ApiError } from '../../core/api/client.ts';
import {
  buildAssetsFieldPayload,
  fetchAssetsWorkspaceId,
  updateIssueCustomField,
} from '../../core/api/customFields.ts';
import {
  addIssueWorklog,
  addJiraComment,
  assignIssue,
  deleteIssueWorklog,
  deleteJiraComment,
  getIssueDetail,
  getIssueWatchers,
  getMyself,
  transitionIssue,
  unwatchIssue,
  updateIssueFields,
  updateIssueWorklog,
  updateJiraComment,
  uploadIssueAttachment,
  watchIssue,
} from '../../core/api/jira.ts';
import {
  addJsmComment,
  addRequestParticipants,
  answerIssueApproval,
  removeRequestParticipants,
} from '../../core/api/jsm.ts';
import type { RuntimeMessage, RuntimeResponse } from '../../core/messaging/protocol.ts';
import { getLocalState, updateLocalState } from '../../core/storage/repo.ts';
import {
  findCachedIssue,
  loadSiteContext,
  MAX_COMMENT_LENGTH,
  normalizeError,
  patchIssueInSnapshots,
} from './context.ts';

export type MutationMessage = Extract<
  RuntimeMessage,
  | { type: 'UPDATE_CUSTOM_FIELD' }
  | { type: 'POST_COMMENT' }
  | { type: 'UPDATE_COMMENT' }
  | { type: 'DELETE_COMMENT' }
  | { type: 'ADD_WORKLOG' }
  | { type: 'UPDATE_WORKLOG' }
  | { type: 'DELETE_WORKLOG' }
  | { type: 'ANSWER_APPROVAL' }
  | { type: 'UPDATE_ISSUE_FIELDS' }
  | { type: 'TRANSITION_ISSUE' }
  | { type: 'ASSIGN_ISSUE' }
  | { type: 'TOGGLE_WATCH' }
  | { type: 'ADD_JSM_PARTICIPANT' }
  | { type: 'REMOVE_JSM_PARTICIPANT' }
  | { type: 'UPLOAD_ATTACHMENT' }
>;

const MAX_UPLOAD_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function decodeAttachmentBase64(dataBase64: string): Uint8Array {
  if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
    throw new ApiError('VALIDATION_ERROR', 'Attachment data is required.');
  }
  const trimmed = dataBase64.trim();
  const commaIdx = trimmed.indexOf(',');
  const rawBase64 =
    trimmed.startsWith('data:') && commaIdx !== -1
      ? trimmed.slice(commaIdx + 1).trim()
      : trimmed;

  // Reject oversized base64 strings before decoding into memory.
  const maxBase64Len = Math.ceil((MAX_UPLOAD_ATTACHMENT_BYTES * 4) / 3) + 4;
  if (rawBase64.length > maxBase64Len) {
    throw new ApiError('VALIDATION_ERROR', 'Attachment exceeds the 10 MB size limit.');
  }

  let binary: string;
  try {
    binary = atob(rawBase64);
  } catch {
    throw new ApiError('VALIDATION_ERROR', 'Invalid base64 attachment payload.');
  }

  if (binary.length === 0) {
    throw new ApiError('VALIDATION_ERROR', 'Attachment file cannot be empty.');
  }
  if (binary.length > MAX_UPLOAD_ATTACHMENT_BYTES) {
    throw new ApiError('VALIDATION_ERROR', 'Attachment exceeds the 10 MB size limit.');
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sanitizeMentions(raw: unknown, maxCount: number): AdfMentionRef[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw
    .filter(
      (m): m is AdfMentionRef =>
        Boolean(m) &&
        typeof m.accountId === 'string' &&
        m.accountId.trim().length > 0 &&
        typeof m.displayName === 'string' &&
        m.displayName.trim().length > 0,
    )
    .slice(0, maxCount);
}

export async function handleMutationMessage(
  message: MutationMessage,
): Promise<RuntimeResponse<unknown>> {
  switch (message.type) {
    case 'UPDATE_CUSTOM_FIELD': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const sync = ctx.sync;
        const local = await getLocalState();
        let payload = message.value;

        if (message.kind === 'assets') {
          const objectIds = Array.isArray(message.assetObjectIds) ? message.assetObjectIds : [];
          if (objectIds.length === 0) {
            payload = [];
          } else {
            let wsId = local.assetsWorkspaceId ?? null;
            if (!wsId) {
              wsId = await fetchAssetsWorkspaceId(ctx.site, ctx.credentials);
              if (wsId) {
                void updateLocalState((prev) => ({ ...prev, assetsWorkspaceId: wsId }));
              }
            }
            if (!wsId) {
              return {
                ok: false,
                error: {
                  code: 'VALIDATION_ERROR',
                  message:
                    'Assets workspace ID is unknown. Open a ticket with an Assets field or import a Custom Fields JSON exported by an admin.',
                },
              };
            }
            payload = buildAssetsFieldPayload(objectIds, wsId);
          }
        }

        await updateIssueCustomField(
          ctx.site,
          message.issueKey,
          message.fieldId,
          payload,
          ctx.credentials,
        );

        // Update cached summary pill in local snapshots if this field is shown in list
        const fieldConfig = (sync.customFields ?? []).find((f) => f.id === message.fieldId);
        if (fieldConfig?.showInList) {
          let displayText = '';
          if (message.kind === 'assets') {
            const ids = Array.isArray(message.assetObjectIds) ? message.assetObjectIds : [];
            displayText = ids
              .map((id) => local.assetLabels[id] || `#${id}`)
              .filter(Boolean)
              .join(', ');
          } else if (typeof message.value === 'string' || typeof message.value === 'number') {
            displayText = String(message.value).trim();
          }

          await updateLocalState((prev) => {
            const nextSnapshots: typeof prev.snapshots = {};
            let mutated = false;
            for (const [qId, snap] of Object.entries(prev.snapshots)) {
              let snapChanged = false;
              const nextIssues = snap.issues.map((issue) => {
                if (issue.key !== message.issueKey) return issue;
                snapChanged = true;
                mutated = true;
                const rest = (issue.customFields ?? []).filter((cf) => cf.id !== message.fieldId);
                const nextCustomFields = displayText
                  ? [...rest, { id: fieldConfig.id, label: fieldConfig.label, text: displayText }]
                  : rest;
                return {
                  ...issue,
                  ...(nextCustomFields.length > 0
                    ? { customFields: nextCustomFields }
                    : { customFields: undefined }),
                };
              });
              nextSnapshots[qId] = snapChanged ? { ...snap, issues: nextIssues } : snap;
            }
            return mutated ? { ...prev, snapshots: nextSnapshots } : prev;
          });
        }

        return { ok: true, data: { updated: true } };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'POST_COMMENT': {
      try {
        if (typeof message.bodyText !== 'string' || message.bodyText.trim().length === 0) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Comment body cannot be empty.',
            },
          };
        }
        if (message.bodyText.length > MAX_COMMENT_LENGTH) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: `Comment body cannot exceed ${MAX_COMMENT_LENGTH} characters.`,
            },
          };
        }

        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }

        const isPublic = message.isPublic === true;

        // JSM Safety Guard: never allow a JSM request to silently post via addJiraComment
        if (message.isJsm !== true) {
          const local = await getLocalState();
          const isCachedJsm = Object.values(local.snapshots).some((snapshot) =>
            snapshot.issues.some((issue) => issue.key === message.issueKey && issue.isJsmRequest),
          );
          const hasAnyCached = Boolean(findCachedIssue(local.snapshots, message.issueKey));
          let isJsmIssue = isCachedJsm;
          if (!isJsmIssue && !hasAnyCached) {
            // Fail closed: do not swallow errors when verifying whether an uncached issue is JSM
            const check = await getIssueDetail(
              ctx.site,
              message.issueKey,
              ctx.credentials,
              undefined,
              {
                enrichRelatedIssues: false,
              },
            );
            isJsmIssue = Boolean(check.isJsmRequest);
          }
          if (isJsmIssue) {
            return {
              ok: false,
              error: {
                code: 'VALIDATION_ERROR',
                message:
                  'This is a JSM request. Refresh the issue to choose Internal note or Reply to customer.',
              },
            };
          }
        }

        const safeMentions = sanitizeMentions(message.mentions, 25);

        const comment =
          message.isJsm === true
            ? await addJsmComment(
                ctx.site,
                message.issueKey,
                message.bodyText,
                isPublic,
                ctx.credentials,
                undefined,
                safeMentions,
              )
            : await addJiraComment(
                ctx.site,
                message.issueKey,
                message.bodyText,
                ctx.credentials,
                undefined,
                safeMentions,
              );

        if (comment.updated) {
          await patchIssueInSnapshots(message.issueKey, (issue) => ({
            ...issue,
            updated: comment.updated,
          }));
        }

        return { ok: true, data: comment };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'UPDATE_COMMENT': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        if (typeof message.bodyText !== 'string' || message.bodyText.trim().length === 0) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Comment cannot be empty.',
            },
          };
        }
        if (message.bodyText.length > MAX_COMMENT_LENGTH) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: `Comment is too long (maximum ${MAX_COMMENT_LENGTH} characters).`,
            },
          };
        }

        const safeMentions = sanitizeMentions(message.mentions, 50);

        const updated = await updateJiraComment(
          ctx.site,
          message.issueKey,
          message.commentId,
          message.bodyText,
          ctx.credentials,
          undefined,
          safeMentions,
        );

        if (updated.updated) {
          await patchIssueInSnapshots(message.issueKey, (issue) => ({
            ...issue,
            updated: updated.updated,
          }));
        }

        return { ok: true, data: updated };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'DELETE_COMMENT': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        await deleteJiraComment(ctx.site, message.issueKey, message.commentId, ctx.credentials);
        return { ok: true, data: { deleted: true } };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'ADD_WORKLOG': {
      try {
        if (typeof message.commentText === 'string' && message.commentText.length > MAX_COMMENT_LENGTH) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: `Work description cannot exceed ${MAX_COMMENT_LENGTH} characters.`,
            },
          };
        }
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const worklog = await addIssueWorklog(
          ctx.site,
          message.issueKey,
          {
            timeSpent: message.timeSpent,
            started: message.started,
            commentText: message.commentText,
            adjustEstimate: message.adjustEstimate,
            newEstimate: message.newEstimate,
            reduceBy: message.reduceBy,
          },
          ctx.credentials,
        );
        const updatedAt = worklog.updated || worklog.created;
        if (updatedAt) {
          await patchIssueInSnapshots(message.issueKey, (issue) => ({
            ...issue,
            updated: updatedAt,
          }));
        }
        return { ok: true, data: worklog };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'UPDATE_WORKLOG': {
      try {
        if (typeof message.commentText === 'string' && message.commentText.length > MAX_COMMENT_LENGTH) {
          return {
            ok: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: `Work description cannot exceed ${MAX_COMMENT_LENGTH} characters.`,
            },
          };
        }
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const worklog = await updateIssueWorklog(
          ctx.site,
          message.issueKey,
          message.worklogId,
          {
            timeSpent: message.timeSpent,
            started: message.started,
            commentText: message.commentText,
            adjustEstimate: message.adjustEstimate,
            newEstimate: message.newEstimate,
            reduceBy: message.reduceBy,
          },
          ctx.credentials,
        );
        const updatedAt = worklog.updated || worklog.created;
        if (updatedAt) {
          await patchIssueInSnapshots(message.issueKey, (issue) => ({
            ...issue,
            updated: updatedAt,
          }));
        }
        return { ok: true, data: worklog };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'DELETE_WORKLOG': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        await deleteIssueWorklog(ctx.site, message.issueKey, message.worklogId, ctx.credentials);
        return { ok: true, data: { deleted: true } };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'ANSWER_APPROVAL': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const updated = await answerIssueApproval(
          ctx.site,
          message.issueKey,
          message.approvalId,
          message.decision,
          ctx.credentials,
        );
        return { ok: true, data: updated };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'UPDATE_ISSUE_FIELDS': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        await updateIssueFields(
          ctx.site,
          message.issueKey,
          {
            ...(message.priority ? { priority: { id: message.priority.id } } : {}),
            ...(message.labels !== undefined ? { labels: message.labels } : {}),
            ...(message.dueDate !== undefined ? { duedate: message.dueDate } : {}),
          },
          ctx.credentials,
        );
        if (message.priority?.name) {
          const nextPriority = {
            id: message.priority.id,
            name: message.priority.name,
            ...(message.priority.iconUrl ? { iconUrl: message.priority.iconUrl } : {}),
          };
          await patchIssueInSnapshots(message.issueKey, (issue) => ({
            ...issue,
            priority: nextPriority,
          }));
        }
        return { ok: true, data: { updated: true } };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'TRANSITION_ISSUE': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }

        await transitionIssue(
          ctx.site,
          message.issueKey,
          message.transitionId,
          ctx.credentials,
          undefined,
          message.fields,
          message.editFields,
        );

        const freshDetail = await getIssueDetail(
          ctx.site,
          message.issueKey,
          ctx.credentials,
          undefined,
          { enrichRelatedIssues: false },
        ).catch(() => null);

        if (freshDetail?.status) {
          await patchIssueInSnapshots(message.issueKey, (issue) => ({
            ...issue,
            status: freshDetail.status,
            ...(freshDetail.updated ? { updated: freshDetail.updated } : {}),
          }));
        }

        return {
          ok: true,
          data: {
            transitioned: true,
            ...(freshDetail?.status ? { status: freshDetail.status } : {}),
          },
        };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'ASSIGN_ISSUE': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }

        await assignIssue(ctx.site, message.issueKey, message.accountId, ctx.credentials);

        await patchIssueInSnapshots(message.issueKey, (issue, currentUser) => {
          if (message.accountId === null) {
            return { ...issue, assignee: null };
          }
          if (message.assignee && message.assignee.accountId === message.accountId) {
            return {
              ...issue,
              assignee: {
                accountId: message.assignee.accountId,
                displayName: message.assignee.displayName,
                ...(message.assignee.avatarUrl ? { avatarUrl: message.assignee.avatarUrl } : {}),
              },
            };
          }
          if (currentUser && message.accountId === currentUser.accountId) {
            return {
              ...issue,
              assignee: {
                accountId: currentUser.accountId,
                displayName: currentUser.displayName,
                ...(currentUser.avatarUrl ? { avatarUrl: currentUser.avatarUrl } : {}),
              },
            };
          }
          return issue;
        });

        return { ok: true, data: { assigned: true } };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'TOGGLE_WATCH': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        if (message.watch) {
          await watchIssue(ctx.site, message.issueKey, ctx.credentials);
        } else {
          const local = await getLocalState();
          let accountId = local.currentUser?.accountId;
          if (!accountId) {
            const myself = await getMyself(ctx.site, ctx.credentials);
            accountId = myself.accountId;
          }
          await unwatchIssue(ctx.site, message.issueKey, accountId, ctx.credentials);
        }

        const watchers = await getIssueWatchers(ctx.site, message.issueKey, ctx.credentials).catch(
          () => ({
            isWatching: message.watch,
            watchCount: message.watch ? 1 : 0,
          }),
        );
        return { ok: true, data: watchers };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'ADD_JSM_PARTICIPANT': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const participants = await addRequestParticipants(
          ctx.site,
          message.issueKey,
          [message.accountId],
          ctx.credentials,
        );
        return { ok: true, data: participants };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'REMOVE_JSM_PARTICIPANT': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const participants = await removeRequestParticipants(
          ctx.site,
          message.issueKey,
          [message.accountId],
          ctx.credentials,
        );
        return { ok: true, data: participants };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }

    case 'UPLOAD_ATTACHMENT': {
      try {
        const ctx = await loadSiteContext();
        if (!ctx.ok) {
          return ctx;
        }
        const bytes = decodeAttachmentBase64(message.dataBase64);
        const uploaded = await uploadIssueAttachment(
          ctx.site,
          message.issueKey,
          {
            filename: message.filename,
            mimeType: message.mimeType || 'application/octet-stream',
            bytes,
          },
          ctx.credentials,
        );
        return { ok: true, data: uploaded };
      } catch (error) {
        return { ok: false, error: normalizeError(error) };
      }
    }
  }
}
