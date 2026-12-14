import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Clock, MessageSquare } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import {
  matchMissingTransitionFields,
  type IssueAttachment,
  type IssueComment,
  type IssueDetail as IssueDetailData,
  type IssueHistoryEntry,
  type IssueTransition,
  type IssueWorklogEntry,
  type MentionUser,
  type TransitionRequiredField,
} from '../../core/api/jira.ts';
import type { IssueApprovalEntry } from '../../core/api/jsm.ts';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import {
  sanitizeDisplayOptions,
  type CurrentUser,
  type CustomFieldConfig,
  type DisplayOptions,
  type IssueSummary,
} from '../../core/storage/schema.ts';
import { AdfRenderer } from './AdfRenderer.tsx';
import { AttachmentGallery } from './AttachmentGallery.tsx';
import { AdsButton, AdsSectionMessage } from './ads/index.ts';
import { Avatar } from './Avatar.tsx';
import {
  ApprovalBanner,
  type AnsweringApprovalState,
} from './issue-detail/ApprovalBanner.tsx';
import { AssigneePicker } from './issue-detail/AssigneePicker.tsx';
import { CustomFieldsGrid } from './issue-detail/CustomFieldsGrid.tsx';
import {
  IssueActivitySection,
  type ActivityTabId,
  type UnifiedActivityItem,
} from './issue-detail/IssueActivitySection.tsx';
import { IssueDetailHeader } from './issue-detail/IssueDetailHeader.tsx';
import { LabelsEditor } from './issue-detail/LabelsEditor.tsx';
import { ParticipantsEditor } from './issue-detail/ParticipantsEditor.tsx';
import { TransitionFormCard } from './issue-detail/TransitionFormCard.tsx';
import { buildIssueUrl } from './IssueRow.tsx';
import { IssueTypeIcon } from './IssueTypeIcon.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { RelatedIssuesSection } from './RelatedIssuesSection.tsx';
import { SlaBadge } from './SlaBadge.tsx';
import { StatusLozenge } from './StatusLozenge.tsx';
import { StatusTransitionMenu } from './StatusTransitionMenu.tsx';
import { Timestamp } from './Timestamp.tsx';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export interface IssueDetailProps {
  issueKey: string;
  initialIssue?: IssueSummary | null;
  siteBaseUrl?: string;
  currentUser?: CurrentUser | null;
  isJsmContext?: boolean;
  jsmAvailable?: boolean;
  initialDraft?: string;
  configuredCustomFields?: CustomFieldConfig[];
  displayOptions?: DisplayOptions;
  assetLabels?: Record<string, string>;
  fieldAssetIds?: Record<string, string[]>;
  showBackButton?: boolean;
  showOpenButton?: boolean;
  railCollapsed?: boolean;
  onToggleRail?: () => void;
  backLabel?: string;
  onNotify?: (message: string, tone?: 'success' | 'info') => void;
  onIssueMutated?: (issueKey: string) => void;
  onNavigateIssue?: (issueKey: string) => void;
  onBack: () => void;
}

export function IssueDetail({
  issueKey,
  initialIssue = null,
  siteBaseUrl,
  currentUser = null,
  isJsmContext = false,
  jsmAvailable = false,
  initialDraft = '',
  configuredCustomFields,
  displayOptions,
  assetLabels,
  fieldAssetIds,
  showBackButton = true,
  showOpenButton = true,
  railCollapsed = false,
  onToggleRail,
  backLabel,
  onNotify,
  onIssueMutated,
  onNavigateIssue,
  onBack,
}: IssueDetailProps) {
  const { t } = useI18n();
  const [detail, setDetail] = useState<IssueDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    message: string;
    isValidation: boolean;
  } | null>(null);
  const [pendingTransition, setPendingTransition] = useState<IssueTransition | null>(null);
  const [transitionValues, setTransitionValues] = useState<Record<string, string | string[]>>({});
  const [submittingTransition, setSubmittingTransition] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignQuery, setReassignQuery] = useState('');
  const [reassignResults, setReassignResults] = useState<MentionUser[]>([]);
  const [reassignLoading, setReassignLoading] = useState(false);
  const [editingDueDate, setEditingDueDate] = useState(false);
  const [dueDateDraft, setDueDateDraft] = useState('');
  const [updatingField, setUpdatingField] = useState(false);
  const [togglingWatch, setTogglingWatch] = useState(false);
  const [updatingParticipants, setUpdatingParticipants] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [commentOrder, setCommentOrder] = useState<'oldest' | 'newest'>('oldest');
  const [commentFilter, setCommentFilter] = useState<'all' | 'internal' | 'public'>('all');
  const [activityTab, setActivityTab] = useState<ActivityTabId>('comments');
  const [historyEntries, setHistoryEntries] = useState<IssueHistoryEntry[] | null>(null);
  const [worklogEntries, setWorklogEntries] = useState<IssueWorklogEntry[] | null>(null);
  const [approvalEntries, setApprovalEntries] = useState<IssueApprovalEntry[] | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [answeringApproval, setAnsweringApproval] = useState<AnsweringApprovalState | null>(null);
  const [copiedCommentId, setCopiedCommentId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [logWorkOpen, setLogWorkOpen] = useState(false);
  const [editingWorklogId, setEditingWorklogId] = useState<string | null>(null);
  const [confirmDeleteWorklogId, setConfirmDeleteWorklogId] = useState<string | null>(null);
  const [deletingWorklogId, setDeletingWorklogId] = useState<string | null>(null);
  const [statusOverride, setStatusOverride] = useState<IssueSummary['status'] | null>(null);
  const [assigneeOverride, setAssigneeOverride] = useState<IssueSummary['assignee'] | undefined>(
    undefined,
  );
  const [copiedAction, setCopiedAction] = useState<'key' | 'link' | null>(null);
  const [copiedFieldId, setCopiedFieldId] = useState<string | null>(null);
  const [editingCustomFieldId, setEditingCustomFieldId] = useState<string | null>(null);
  const [customFieldDraft, setCustomFieldDraft] = useState<string | string[]>('');
  const [assetPickerQuery, setAssetPickerQuery] = useState('');
  const [savingCustomField, setSavingCustomField] = useState(false);
  const [editMetaFields, setEditMetaFields] = useState<TransitionRequiredField[] | null>(null);
  const [loadingEditMeta, setLoadingEditMeta] = useState(false);
  const [descriptionOpen, setDescriptionOpen] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [summarySticky, setSummarySticky] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const commentsSectionRef = useRef<HTMLElement | null>(null);
  const requestIdRef = useRef(0);
  const activeIssueKeyRef = useRef(issueKey);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const display = useMemo(() => sanitizeDisplayOptions(displayOptions), [displayOptions]);
  const includeSla = Boolean(
    display.showSlas && (isJsmContext || initialIssue?.isJsmRequest || jsmAvailable),
  );
  const fieldCopyTimerRef = useRef<number | null>(null);
  const commentCopyTimerRef = useRef<number | null>(null);

  const fetchDetail = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    const response = await sendRuntimeMessage<IssueDetailData>({
      type: 'FETCH_ISSUE_DETAIL',
      issueKey,
      includeSla,
    });

    if (reqId !== requestIdRef.current) {
      return;
    }

    if (response.ok && response.data) {
      setDetail(response.data);
      if (response.data.approvals !== undefined) {
        setApprovalEntries(response.data.approvals);
      }
      setStatusOverride(null);
      setAssigneeOverride(undefined);
      setError(null);
    } else {
      setError(
        response.ok
          ? 'Unable to load issue details.'
          : response.error.message || 'Unable to load issue details.',
      );
    }
    setLoading(false);
  }, [issueKey, includeSla]);

  useEffect(() => {
    activeIssueKeyRef.current = issueKey;
    setDetail(null);
    setActionNotice(null);
    setPendingTransition(null);
    setTransitionValues({});
    setSubmittingTransition(false);
    setAssigning(false);
    setReassignOpen(false);
    setReassignQuery('');
    setReassignResults([]);
    setCommentFilter('all');
    setActivityTab('comments');
    setHistoryEntries(null);
    setWorklogEntries(null);
    setApprovalEntries(null);
    setActivityLoading(false);
    setActivityError(null);
    setAnsweringApproval(null);
    setEditingCommentId(null);
    setConfirmDeleteCommentId(null);
    setDeletingCommentId(null);
    setLogWorkOpen(false);
    setEditingWorklogId(null);
    setConfirmDeleteWorklogId(null);
    setDeletingWorklogId(null);
    setStatusOverride(null);
    setAssigneeOverride(undefined);
    setEditingCustomFieldId(null);
    setEditingDueDate(false);
    setDueDateDraft('');
    setUpdatingField(false);
    setSavingCustomField(false);
    setLoadingEditMeta(false);
    setTogglingWatch(false);
    setUpdatingParticipants(false);
    setUploadingAttachment(false);
    setCustomFieldDraft('');
    setAssetPickerQuery('');
    setEditMetaFields(null);
    setSummarySticky(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [issueKey]);

  useEffect(() => {
    void fetchDetail();
  }, [fetchDetail]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (fieldCopyTimerRef.current !== null) {
        window.clearTimeout(fieldCopyTimerRef.current);
      }
      if (commentCopyTimerRef.current !== null) {
        window.clearTimeout(commentCopyTimerRef.current);
      }
    };
  }, []);

  const flashCopied = (kind: 'key' | 'link') => {
    setCopiedAction(kind);
    onNotify?.(kind === 'key' ? `Copied ${issueKey}` : `Copied link to ${issueKey}`);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedAction(null);
    }, 1500);
  };

  const issueUrl = buildIssueUrl(siteBaseUrl, issueKey);

  const handleCopyKey = () => {
    void navigator.clipboard.writeText(issueKey).then(() => flashCopied('key'));
  };

  const handleCopyLink = () => {
    if (!issueUrl) return;
    void navigator.clipboard.writeText(issueUrl).then(() => flashCopied('link'));
  };

  const handleOpenInJira = () => {
    if (!issueUrl) return;
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: issueUrl });
    } else {
      window.open(issueUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleTransitioned = useCallback(
    (newStatus: IssueTransition['to']) => {
      setActionNotice(null);
      setPendingTransition(null);
      setTransitionValues({});
      setStatusOverride(newStatus);
      setDetail((prev) => (prev ? { ...prev, status: newStatus } : prev));
      onIssueMutated?.(issueKey);
      onNotify?.(`Moved to ${newStatus.name}`);
      void fetchDetail();
    },
    [fetchDetail, issueKey, onIssueMutated, onNotify],
  );

  const handleTransitionRequiresInput = useCallback((transition: IssueTransition) => {
    const reqFields = transition.requiredFields ?? [];
    const unsupported = reqFields.filter((f) => f.kind === 'unsupported');
    if (unsupported.length > 0) {
      const names = unsupported.map((f) => f.name).join(', ');
      setPendingTransition(null);
      setActionNotice({
        message: `Requires ${names}. Complete this transition in Jira.`,
        isValidation: true,
      });
      return;
    }

    const defaults: Record<string, string | string[]> = {};
    for (const field of reqFields) {
      if (field.kind === 'multiselect') {
        defaults[field.key] = [];
      } else if (field.kind === 'select' && field.allowedValues && field.allowedValues.length === 1) {
        defaults[field.key] = field.allowedValues[0].id;
      } else {
        defaults[field.key] = '';
      }
    }
    setActionNotice(null);
    setTransitionValues(defaults);
    setPendingTransition(transition);
  }, []);

  const resolveValidatorMissingFields = useCallback(
    async (
      errorMessage: string,
      transition: IssueTransition,
      targetIssueKey: string,
    ): Promise<TransitionRequiredField[]> => {
      const fromScreen = matchMissingTransitionFields(errorMessage, transition.screenFields ?? []);
      if (fromScreen.length > 0) {
        return fromScreen;
      }

      const editRes = await sendRuntimeMessage<TransitionRequiredField[]>({
        type: 'GET_EDIT_FIELDS',
        issueKey: targetIssueKey,
      });
      if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
        return [];
      }
      if (!editRes.ok || !Array.isArray(editRes.data)) {
        return [];
      }
      return matchMissingTransitionFields(errorMessage, editRes.data);
    },
    [],
  );

  const handleSubmitPendingTransition = useCallback(async () => {
    if (!pendingTransition || submittingTransition) return;
    const reqFields = pendingTransition.requiredFields ?? [];
    const transitionFields: Record<string, unknown> = {};
    const editFields: Record<string, unknown> = {};

    for (const field of reqFields) {
      const targetBag = field.viaEdit ? editFields : transitionFields;
      const stored = transitionValues[field.key];
      if (field.kind === 'multiselect') {
        const selected = Array.isArray(stored) ? stored.filter((v) => v.trim().length > 0) : [];
        if (selected.length === 0) {
          return;
        }
        const formatKey = field.valueFormat ?? 'id';
        targetBag[field.key] = selected.map((val) => ({ [formatKey]: val }));
        continue;
      }

      const raw = typeof stored === 'string' ? stored.trim() : '';
      if (!raw) {
        return;
      }
      if (field.kind === 'select') {
        const formatKey = field.valueFormat ?? 'id';
        targetBag[field.key] = { [formatKey]: raw };
      } else if (field.kind === 'number') {
        const parsed = Number(raw);
        if (Number.isNaN(parsed)) {
          setActionNotice({
            message: `${field.name} must be a valid number.`,
            isValidation: false,
          });
          return;
        }
        targetBag[field.key] = parsed;
      } else {
        targetBag[field.key] = raw;
      }
    }

    const targetIssueKey = issueKey;
    const targetTransition = pendingTransition;
    setSubmittingTransition(true);
    setActionNotice(null);

    const response = await sendRuntimeMessage<{
      transitioned: boolean;
      status?: IssueTransition['to'];
    }>({
      type: 'TRANSITION_ISSUE',
      issueKey: targetIssueKey,
      transitionId: targetTransition.id,
      ...(Object.keys(transitionFields).length > 0 ? { fields: transitionFields } : {}),
      ...(Object.keys(editFields).length > 0 ? { editFields } : {}),
    });

    if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
      return;
    }

    setSubmittingTransition(false);

    if (response.ok) {
      handleTransitioned(response.data?.status ?? targetTransition.to);
    } else {
      const isValidation = response.error.code === 'VALIDATION_ERROR';
      const errMsg =
        response.error.message ||
        (isValidation
          ? 'This transition requires additional fields on a transition screen in Jira.'
          : 'Unable to transition issue.');

      if (isValidation) {
        const extra = await resolveValidatorMissingFields(errMsg, targetTransition, targetIssueKey);
        const existingKeys = new Set(reqFields.map((f) => f.key));
        const newlyMatched = extra.filter((f) => !existingKeys.has(f.key) && f.kind !== 'unsupported');
        if (
          newlyMatched.length > 0 &&
          mountedRef.current &&
          activeIssueKeyRef.current === targetIssueKey
        ) {
          setPendingTransition({
            ...targetTransition,
            requiredFields: [...reqFields, ...newlyMatched],
          });
          setTransitionValues((prev) => {
            const next = { ...prev };
            for (const f of newlyMatched) {
              if (!(f.key in next)) {
                next[f.key] =
                  f.kind === 'multiselect'
                    ? []
                    : f.kind === 'select' && f.allowedValues && f.allowedValues.length === 1
                      ? f.allowedValues[0].id
                      : '';
              }
            }
            return next;
          });
          return;
        }
      }

      setActionNotice({
        message: errMsg,
        isValidation,
      });
    }
  }, [
    handleTransitioned,
    issueKey,
    pendingTransition,
    resolveValidatorMissingFields,
    submittingTransition,
    transitionValues,
  ]);

  const handleTransitionError = useCallback(
    (message: string, isValidation: boolean, failedTransition?: IssueTransition) => {
      if (isValidation && failedTransition) {
        const targetIssueKey = issueKey;
        void resolveValidatorMissingFields(message, failedTransition, targetIssueKey).then(
          (matched) => {
            if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
              return;
            }
            const usable = matched.filter((f) => f.kind !== 'unsupported');
            if (usable.length > 0) {
              handleTransitionRequiresInput({
                ...failedTransition,
                requiredFields: usable,
              });
              return;
            }
            setPendingTransition(null);
            setActionNotice({ message, isValidation });
          },
        );
        return;
      }

      setPendingTransition(null);
      setActionNotice({ message, isValidation });
    },
    [handleTransitionRequiresInput, issueKey, resolveValidatorMissingFields],
  );

  // Debounced assignable user search when Reassign picker is open
  useEffect(() => {
    if (!reassignOpen) return;
    let active = true;
    setReassignLoading(true);
    const timer = window.setTimeout(() => {
      void sendRuntimeMessage<MentionUser[]>({
        type: 'SEARCH_ASSIGNABLE_USERS',
        issueKey,
        query: reassignQuery,
      }).then((res) => {
        if (!active) return;
        setReassignLoading(false);
        setReassignResults(res.ok && Array.isArray(res.data) ? res.data : []);
      });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [issueKey, reassignOpen, reassignQuery]);

  const handleUpdateLabels = useCallback(
    async (nextLabels: string[]) => {
      if (updatingField) return;
      const targetIssueKey = issueKey;
      setUpdatingField(true);
      setActionNotice(null);
      const res = await sendRuntimeMessage({
        type: 'UPDATE_ISSUE_FIELDS',
        issueKey: targetIssueKey,
        labels: nextLabels,
      });
      if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) return;
      setUpdatingField(false);
      if (res.ok) {
        setDetail((prev) => (prev ? { ...prev, labels: nextLabels } : prev));
      } else {
        setActionNotice({
          message: res.error.message || 'Unable to update labels.',
          isValidation: false,
        });
      }
    },
    [issueKey, updatingField],
  );

  const handleUpdateDueDate = useCallback(
    async (nextDueDate: string | null) => {
      if (updatingField) return;
      const targetIssueKey = issueKey;
      const normalized = nextDueDate && nextDueDate.trim() ? nextDueDate.trim() : null;
      setUpdatingField(true);
      setActionNotice(null);
      const res = await sendRuntimeMessage({
        type: 'UPDATE_ISSUE_FIELDS',
        issueKey: targetIssueKey,
        dueDate: normalized,
      });
      if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) return;
      setUpdatingField(false);
      setEditingDueDate(false);
      if (res.ok) {
        setDetail((prev) => (prev ? { ...prev, dueDate: normalized } : prev));
        onNotify?.(normalized ? t('detail.dueDateUpdatedToast') : t('detail.dueDateClearedToast'));
      } else {
        setActionNotice({
          message: res.error.message || t('detail.dueDateError'),
          isValidation: false,
        });
      }
    },
    [issueKey, onNotify, t, updatingField],
  );

  const handleToggleWatch = useCallback(async () => {
    if (togglingWatch || !detail?.watchers) return;
    const targetIssueKey = issueKey;
    const nextWatch = !detail.watchers.isWatching;
    setTogglingWatch(true);
    setActionNotice(null);

    const res = await sendRuntimeMessage<{ watchCount: number; isWatching: boolean }>({
      type: 'TOGGLE_WATCH',
      issueKey: targetIssueKey,
      watch: nextWatch,
    });

    if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) return;
    setTogglingWatch(false);

    if (res.ok && res.data) {
      setDetail((prev) => (prev ? { ...prev, watchers: res.data } : prev));
      onNotify?.(res.data.isWatching ? t('detail.watchingToast') : t('detail.unwatchedToast'));
    } else {
      setActionNotice({
        message: res.ok
          ? t('detail.watchError')
          : res.error.message || t('detail.watchError'),
        isValidation: false,
      });
    }
  }, [detail?.watchers, issueKey, onNotify, t, togglingWatch]);

  const handleAddParticipant = useCallback(
    async (accountId: string) => {
      if (updatingParticipants) return;
      const targetIssueKey = issueKey;
      setUpdatingParticipants(true);
      setActionNotice(null);

      const res = await sendRuntimeMessage<MentionUser[]>({
        type: 'ADD_JSM_PARTICIPANT',
        issueKey: targetIssueKey,
        accountId,
      });

      if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) return;
      setUpdatingParticipants(false);

      if (res.ok && Array.isArray(res.data)) {
        setDetail((prev) => (prev ? { ...prev, participants: res.data } : prev));
      } else {
        setActionNotice({
          message: res.ok
            ? t('detail.addParticipantError')
            : res.error.message || t('detail.addParticipantError'),
          isValidation: false,
        });
      }
    },
    [issueKey, t, updatingParticipants],
  );

  const handleRemoveParticipant = useCallback(
    async (accountId: string) => {
      if (updatingParticipants) return;
      const targetIssueKey = issueKey;
      setUpdatingParticipants(true);
      setActionNotice(null);

      const res = await sendRuntimeMessage<MentionUser[]>({
        type: 'REMOVE_JSM_PARTICIPANT',
        issueKey: targetIssueKey,
        accountId,
      });

      if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) return;
      setUpdatingParticipants(false);

      if (res.ok && Array.isArray(res.data)) {
        setDetail((prev) => (prev ? { ...prev, participants: res.data } : prev));
      } else {
        setActionNotice({
          message: res.ok
            ? t('detail.removeParticipantError')
            : res.error.message || t('detail.removeParticipantError'),
          isValidation: false,
        });
      }
    },
    [issueKey, t, updatingParticipants],
  );

  const handleUploadAttachments = useCallback(
    async (files: FileList) => {
      if (uploadingAttachment || files.length === 0) return;
      const targetIssueKey = issueKey;
      setUploadingAttachment(true);
      setActionNotice(null);

      let uploadedAny = false;
      try {
        for (const file of Array.from(files)) {
          if (file.size > MAX_ATTACHMENT_BYTES) {
            setActionNotice({
              message: t('detail.attachmentTooLarge'),
              isValidation: false,
            });
            continue;
          }

          let dataBase64: string;
          try {
            dataBase64 = await readFileAsBase64(file);
          } catch {
            if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) return;
            setActionNotice({
              message: t('detail.fileReadError', { filename: file.name }),
              isValidation: false,
            });
            continue;
          }

          if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) return;

          const res = await sendRuntimeMessage<IssueAttachment[]>({
            type: 'UPLOAD_ATTACHMENT',
            issueKey: targetIssueKey,
            filename: file.name,
            mimeType: file.type || 'application/octet-stream',
            dataBase64,
          });

          if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) return;

          if (res.ok && Array.isArray(res.data)) {
            const added = res.data;
            setDetail((prev) => {
              if (!prev) return prev;
              const existing = prev.attachments ?? [];
              const existingIds = new Set(existing.map((a) => a.id));
              const merged = [...existing, ...added.filter((a) => !existingIds.has(a.id))];
              return { ...prev, attachments: merged };
            });
            uploadedAny = true;
          } else {
            setActionNotice({
              message: res.ok
                ? t('detail.uploadAttachmentError')
                : res.error.message || t('detail.uploadAttachmentError'),
              isValidation: false,
            });
          }
        }
      } finally {
        if (mountedRef.current && activeIssueKeyRef.current === targetIssueKey) {
          setUploadingAttachment(false);
          if (uploadedAny) {
            onNotify?.(t('detail.attachmentUploadedToast'));
          }
        }
      }
    },
    [issueKey, onNotify, t, uploadingAttachment],
  );

  const handleAssign = useCallback(
    async (
      accountId: string | null,
      targetUser?: { accountId: string; displayName: string; avatarUrl?: string },
    ) => {
      if (assigning) return;
      const targetIssueKey = issueKey;
      setAssigning(true);
      setActionNotice(null);

      const assigneePayload =
        targetUser ??
        (accountId && currentUser && accountId === currentUser.accountId
          ? {
              accountId: currentUser.accountId,
              displayName: currentUser.displayName,
              ...(currentUser.avatarUrl ? { avatarUrl: currentUser.avatarUrl } : {}),
            }
          : undefined);

      const response = await sendRuntimeMessage<void>({
        type: 'ASSIGN_ISSUE',
        issueKey: targetIssueKey,
        accountId,
        ...(assigneePayload ? { assignee: assigneePayload } : {}),
      });

      if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
        return;
      }

      setAssigning(false);

      if (response.ok) {
        const nextAssignee = accountId ? (assigneePayload ?? null) : null;
        setAssigneeOverride(nextAssignee);
        setDetail((prev) => (prev ? { ...prev, assignee: nextAssignee } : prev));
        setReassignOpen(false);
        setReassignQuery('');
        onIssueMutated?.(targetIssueKey);
        if (nextAssignee) {
          const isSelf = currentUser && nextAssignee.accountId === currentUser.accountId;
          onNotify?.(isSelf ? 'Assigned to you' : `Assigned to ${nextAssignee.displayName}`);
        } else {
          onNotify?.(`Unassigned ${targetIssueKey}`, 'info');
        }
      } else {
        setActionNotice({
          message: response.error.message || 'Unable to update assignee.',
          isValidation: false,
        });
      }
    },
    [assigning, currentUser, issueKey, onIssueMutated, onNotify],
  );

  const handleCommentAdded = useCallback(
    (comment: IssueComment) => {
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              comments: [...prev.comments, comment],
              ...(prev.commentTotal !== undefined
                ? { commentTotal: prev.commentTotal + 1 }
                : {}),
            }
          : prev,
      );
      const isJsm = Boolean(
        isJsmContext ||
          detail?.isJsmRequest ||
          initialIssue?.isJsmRequest ||
          (detail?.slas && detail.slas.length > 0) ||
          detail?.comments.some((c) => c.isInternal),
      );
      onNotify?.(
        comment.isInternal
          ? 'Posted internal note'
          : isJsm
            ? 'Sent customer reply'
            : 'Comment posted',
      );
    },
    [detail?.comments, detail?.isJsmRequest, detail?.slas, initialIssue?.isJsmRequest, isJsmContext, onNotify],
  );

  const handleCommentUpdated = useCallback((updated: IssueComment) => {
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            comments: prev.comments.map((c) =>
              c.id === updated.id
                ? {
                    ...c,
                    ...updated,
                    isInternal: c.isInternal,
                  }
                : c,
            ),
          }
        : prev,
    );
    setEditingCommentId(null);
  }, []);

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      if (deletingCommentId) return;
      const targetIssueKey = issueKey;
      setDeletingCommentId(commentId);
      setActionNotice(null);

      const res = await sendRuntimeMessage<{ deleted: boolean }>({
        type: 'DELETE_COMMENT',
        issueKey: targetIssueKey,
        commentId,
      });

      if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
        return;
      }

      setDeletingCommentId(null);
      if (res.ok) {
        setConfirmDeleteCommentId(null);
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments.filter((c) => c.id !== commentId),
                ...(prev.commentTotal !== undefined
                  ? { commentTotal: Math.max(0, prev.commentTotal - 1) }
                  : {}),
              }
            : prev,
        );
      } else {
        setActionNotice({
          message: res.error.message || 'Unable to delete comment.',
          isValidation: false,
        });
      }
    },
    [deletingCommentId, issueKey],
  );

  const handleWorklogAdded = useCallback(
    (entry: IssueWorklogEntry) => {
      setWorklogEntries((prev) => (prev ? [...prev, entry] : [entry]));
      setLogWorkOpen(false);
      onIssueMutated?.(issueKey);
      onNotify?.(t('worklog.loggedToast', { time: entry.timeSpent }));
      void fetchDetail();
    },
    [fetchDetail, issueKey, onIssueMutated, onNotify, t],
  );

  const handleWorklogUpdated = useCallback(
    (updated: IssueWorklogEntry) => {
      setWorklogEntries((prev) =>
        prev ? prev.map((wl) => (wl.id === updated.id ? updated : wl)) : [updated],
      );
      setEditingWorklogId(null);
      onIssueMutated?.(issueKey);
      onNotify?.(t('worklog.updatedToast'));
      void fetchDetail();
    },
    [fetchDetail, issueKey, onIssueMutated, onNotify, t],
  );

  const handleDeleteWorklog = useCallback(
    async (worklogId: string) => {
      if (deletingWorklogId) return;
      const targetIssueKey = issueKey;
      setDeletingWorklogId(worklogId);
      setActionNotice(null);

      const res = await sendRuntimeMessage<{ deleted: boolean }>({
        type: 'DELETE_WORKLOG',
        issueKey: targetIssueKey,
        worklogId,
      });

      if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
        return;
      }

      setDeletingWorklogId(null);
      if (res.ok) {
        setConfirmDeleteWorklogId(null);
        setWorklogEntries((prev) => (prev ? prev.filter((wl) => wl.id !== worklogId) : prev));
        onIssueMutated?.(targetIssueKey);
        onNotify?.(t('worklog.deletedToast'));
        void fetchDetail();
      } else {
        setActionNotice({
          message: res.error.message || 'Unable to delete worklog.',
          isValidation: false,
        });
      }
    },
    [deletingWorklogId, fetchDetail, issueKey, onIssueMutated, onNotify, t],
  );

  const activeIssue = detail ?? initialIssue;
  const displayedStatus = statusOverride ?? activeIssue?.status ?? null;
  const displayedAssignee =
    assigneeOverride !== undefined ? assigneeOverride : (activeIssue?.assignee ?? null);
  const isJsmTicket = Boolean(
    isJsmContext ||
      activeIssue?.isJsmRequest ||
      (detail?.slas && detail.slas.length > 0) ||
      detail?.comments.some((c) => c.isInternal),
  );
  const canTransition = detail?.permissions ? detail.permissions.canTransition : true;
  const canAssign = detail?.permissions ? detail.permissions.canAssign : true;
  const canComment = detail?.permissions ? detail.permissions.canComment : true;
  const canEdit = detail?.permissions ? detail.permissions.canEdit : false;
  const canAttach = detail?.permissions ? (detail.permissions.canAttach ?? canEdit) : canEdit;
  const canLogWork = detail?.permissions ? (detail.permissions.canLogWork ?? true) : true;
  const commentContextLoading = !detail && !isJsmTicket;

  const displayedCustomFields = useMemo(() => {
    const valueById = new Map((detail?.customFields ?? []).map((cf) => [cf.id, cf]));
    const enabledConfigs = (configuredCustomFields ?? []).filter((cf) => cf.enabled);
    if (enabledConfigs.length === 0) {
      return (detail?.customFields ?? []).map((val) => ({
        id: val.id,
        label: val.label,
        kind: val.kind,
        value: val,
      }));
    }
    return enabledConfigs
      .map((cfg) => ({
        id: cfg.id,
        label: cfg.label,
        kind: cfg.kind,
        value: valueById.get(cfg.id) ?? null,
      }))
      .filter((entry) => Boolean(entry.value) || canEdit);
  }, [configuredCustomFields, detail?.customFields, canEdit]);

  const startEditingCustomField = useCallback(
    async (
      fieldId: string,
      kind: CustomFieldConfig['kind'],
      currentValue: NonNullable<IssueDetailData['customFields']>[number] | null,
    ) => {
      setEditingCustomFieldId(fieldId);
      setAssetPickerQuery('');
      setActionNotice(null);

      if (kind === 'assets') {
        setCustomFieldDraft(currentValue?.assetObjectIds ?? []);
        return;
      }

      if (kind === 'select' || kind === 'multiselect') {
        setCustomFieldDraft(kind === 'multiselect' ? [] : '');
        if (!editMetaFields && !loadingEditMeta) {
          const targetIssueKey = issueKey;
          setLoadingEditMeta(true);
          try {
            const res = await sendRuntimeMessage<TransitionRequiredField[]>({
              type: 'GET_EDIT_FIELDS',
              issueKey: targetIssueKey,
            });
            if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
              return;
            }
            if (res.ok && Array.isArray(res.data)) {
              setEditMetaFields(res.data);
            }
          } finally {
            if (mountedRef.current && activeIssueKeyRef.current === targetIssueKey) {
              setLoadingEditMeta(false);
            }
          }
        }
        return;
      }

      setCustomFieldDraft(currentValue?.text ?? '');
    },
    [editMetaFields, issueKey, loadingEditMeta],
  );

  const saveCustomFieldUpdate = useCallback(
    async (
      fieldId: string,
      kind: CustomFieldConfig['kind'],
      payload: { value?: unknown; assetObjectIds?: string[] },
    ) => {
      if (savingCustomField) return;
      const targetIssueKey = issueKey;
      setSavingCustomField(true);
      setActionNotice(null);
      try {
        const res = await sendRuntimeMessage<{ updated: boolean }>({
          type: 'UPDATE_CUSTOM_FIELD',
          issueKey: targetIssueKey,
          fieldId,
          kind: kind === 'user' ? 'other' : kind,
          value: payload.value ?? null,
          ...(payload.assetObjectIds ? { assetObjectIds: payload.assetObjectIds } : {}),
        });
        if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
          return;
        }
        if (!res.ok) {
          setActionNotice({
            message: res.error.message || 'Could not update custom field.',
            isValidation: true,
          });
          return;
        }
        setEditingCustomFieldId(null);
        setAssetPickerQuery('');
        await fetchDetail();
      } finally {
        if (mountedRef.current && activeIssueKeyRef.current === targetIssueKey) {
          setSavingCustomField(false);
        }
      }
    },
    [fetchDetail, issueKey, savingCustomField],
  );

  const displayedComments = useMemo(() => {
    const raw = detail?.comments ?? [];
    const filtered =
      !isJsmTicket || commentFilter === 'all'
        ? raw
        : raw.filter((c) => (commentFilter === 'internal' ? c.isInternal : !c.isInternal));
    return commentOrder === 'newest' ? [...filtered].reverse() : filtered;
  }, [detail?.comments, isJsmTicket, commentFilter, commentOrder]);

  const loadActivityForTab = useCallback(
    async (tab: ActivityTabId) => {
      if (tab === 'comments') return;
      const needHistory = (tab === 'history' || tab === 'all') && historyEntries === null;
      const needWorklog = (tab === 'worklog' || tab === 'all') && worklogEntries === null;
      const needApprovals =
        (tab === 'approvals' || (tab === 'all' && isJsmTicket)) && approvalEntries === null;
      if (!needHistory && !needWorklog && !needApprovals) return;

      const targetKey = issueKey;
      setActivityLoading(true);
      setActivityError(null);

      const kind: 'history' | 'worklog' | 'approvals' | 'all' =
        tab === 'all'
          ? 'all'
          : tab === 'history'
            ? 'history'
            : tab === 'worklog'
              ? 'worklog'
              : 'approvals';

      const res = await sendRuntimeMessage<{
        history?: IssueHistoryEntry[];
        worklogs?: IssueWorklogEntry[];
        approvals?: IssueApprovalEntry[];
      }>({
        type: 'FETCH_ISSUE_ACTIVITY',
        issueKey: targetKey,
        kind,
        includeApprovals: isJsmTicket,
      });

      if (!mountedRef.current || activeIssueKeyRef.current !== targetKey) return;
      setActivityLoading(false);

      if (res.ok && res.data) {
        if (res.data.history !== undefined) setHistoryEntries(res.data.history);
        if (res.data.worklogs !== undefined) setWorklogEntries(res.data.worklogs);
        if (res.data.approvals !== undefined) setApprovalEntries(res.data.approvals);
      } else {
        setActivityError(res.ok ? 'Unable to load activity.' : res.error.message);
      }
    },
    [approvalEntries, historyEntries, isJsmTicket, issueKey, worklogEntries],
  );

  const handleSelectActivityTab = useCallback(
    (nextTab: ActivityTabId) => {
      setActivityTab(nextTab);
      setActivityError(null);
      void loadActivityForTab(nextTab);
    },
    [loadActivityForTab],
  );

  const handleAnswerApproval = useCallback(
    async (approvalId: string, decision: 'approve' | 'decline') => {
      if (answeringApproval) return;
      const targetKey = issueKey;
      setAnsweringApproval({ id: approvalId, decision });
      setActivityError(null);
      setActionNotice(null);
      const res = await sendRuntimeMessage<IssueApprovalEntry>({
        type: 'ANSWER_APPROVAL',
        issueKey: targetKey,
        approvalId,
        decision,
      });
      if (!mountedRef.current || activeIssueKeyRef.current !== targetKey) return;
      setAnsweringApproval(null);
      if (res.ok && res.data) {
        setApprovalEntries((prev) =>
          (prev ?? []).map((ap) => (ap.id === approvalId ? res.data! : ap)),
        );
        onNotify?.(
          decision === 'approve' ? t('approvals.approvedToast') : t('approvals.declinedToast'),
        );
        onIssueMutated?.(targetKey);
        void fetchDetail();
      } else {
        const msg = res.ok ? t('approvals.submitError') : res.error.message;
        setActivityError(msg);
        setActionNotice({ message: msg, isValidation: false });
      }
    },
    [answeringApproval, fetchDetail, issueKey, onIssueMutated, onNotify, t],
  );

  const sortedHistory = useMemo(() => {
    const list = [...(historyEntries ?? [])];
    list.sort((a, b) => (Date.parse(a.created) || 0) - (Date.parse(b.created) || 0));
    return commentOrder === 'newest' ? list.reverse() : list;
  }, [historyEntries, commentOrder]);

  const sortedWorklogs = useMemo(() => {
    const list = [...(worklogEntries ?? [])];
    list.sort(
      (a, b) =>
        (Date.parse(a.started || a.created) || 0) - (Date.parse(b.started || b.created) || 0),
    );
    return commentOrder === 'newest' ? list.reverse() : list;
  }, [worklogEntries, commentOrder]);

  const sortedApprovals = useMemo(() => {
    const list = [...(approvalEntries ?? [])];
    list.sort((a, b) => (Date.parse(a.created) || 0) - (Date.parse(b.created) || 0));
    return commentOrder === 'newest' ? list.reverse() : list;
  }, [approvalEntries, commentOrder]);

  const unifiedActivity = useMemo(() => {
    const items: UnifiedActivityItem[] = [];
    for (const comment of displayedComments) {
      items.push({
        kind: 'comment',
        sortMs: Date.parse(comment.created) || 0,
        key: `comment-${comment.id}`,
        comment,
      });
    }
    for (const entry of historyEntries ?? []) {
      items.push({
        kind: 'history',
        sortMs: Date.parse(entry.created) || 0,
        key: `history-${entry.id}`,
        entry,
      });
    }
    for (const entry of worklogEntries ?? []) {
      items.push({
        kind: 'worklog',
        sortMs: Date.parse(entry.started || entry.created) || 0,
        key: `worklog-${entry.id}`,
        entry,
      });
    }
    if (isJsmTicket) {
      for (const entry of approvalEntries ?? []) {
        items.push({
          kind: 'approval',
          sortMs: Date.parse(entry.created) || 0,
          key: `approval-${entry.id}`,
          entry,
        });
      }
    }
    items.sort((a, b) => (commentOrder === 'newest' ? b.sortMs - a.sortMs : a.sortMs - b.sortMs));
    return items;
  }, [
    displayedComments,
    historyEntries,
    worklogEntries,
    approvalEntries,
    isJsmTicket,
    commentOrder,
  ]);

  const canSubmitPendingTransition = Boolean(
    pendingTransition &&
      !submittingTransition &&
      (pendingTransition.requiredFields ?? []).every((f) => {
        const val = transitionValues[f.key];
        if (f.kind === 'multiselect') {
          return Array.isArray(val) && val.length > 0;
        }
        return typeof val === 'string' && val.trim().length > 0;
      }),
  );

  const handleScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    const titleEl = titleRef.current;
    if (!container || !titleEl) {
      setSummarySticky(false);
      return;
    }
    const headerBottom = container.getBoundingClientRect().top;
    const titleBottom = titleEl.getBoundingClientRect().bottom;
    setSummarySticky(titleBottom <= headerBottom);
  }, []);

  const handleJumpToComments = useCallback(() => {
    commentsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleOpenLogWork = useCallback(() => {
    handleSelectActivityTab('worklog');
    setLogWorkOpen(true);
    setEditingWorklogId(null);
    setConfirmDeleteWorklogId(null);
    window.requestAnimationFrame(() => {
      commentsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [handleSelectActivityTab]);

  const commentCount = detail ? (detail.commentTotal ?? detail.comments.length) : null;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <IssueDetailHeader
        issueKey={issueKey}
        activeIssue={activeIssue}
        isJsmTicket={isJsmTicket}
        issueUrl={issueUrl}
        loading={loading}
        copiedAction={copiedAction}
        summarySticky={summarySticky}
        showBackButton={showBackButton}
        showOpenButton={showOpenButton}
        railCollapsed={railCollapsed}
        backLabel={backLabel}
        onToggleRail={onToggleRail}
        onBack={onBack}
        onCopyKey={handleCopyKey}
        onCopyLink={handleCopyLink}
        onRefresh={() => void fetchDetail()}
        onOpenInJira={handleOpenInJira}
        onScrollToTop={() => scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
        watchers={detail?.watchers ?? null}
        togglingWatch={togglingWatch}
        onToggleWatch={detail?.watchers ? () => void handleToggleWatch() : undefined}
      />

      {/* Main Scroll Body */}
      <main
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="qbrief-scroll-shadows flex-1 min-h-0 overflow-y-auto"
      >
        <div
          key={issueKey}
          className="qbrief-ticket-enter px-[var(--ticket-inset)] py-3 flex flex-col gap-3"
        >
          {error && (
            <AdsSectionMessage
              appearance="error"
              actions={[
                {
                  key: 'retry',
                  label: loading ? 'Retrying…' : 'Retry',
                  onClick: () => {
                    if (!loading) void fetchDetail();
                  },
                },
              ]}
            >
              <p className="m-0 text-[12px]">{error}</p>
            </AdsSectionMessage>
          )}

          {/* Jira Title + Solid Status Button */}
          {activeIssue ? (
            <div className="flex flex-col gap-2">
              <h1
                ref={titleRef}
                className="text-[18px] font-semibold leading-[23px] tracking-[-0.01em] break-words m-0"
                style={{ color: 'var(--ds-text)' }}
              >
                {activeIssue.summary}
              </h1>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  {displayedStatus &&
                    (canTransition ? (
                      <StatusTransitionMenu
                        key={issueKey}
                        issueKey={issueKey}
                        currentStatus={displayedStatus}
                        onTransitioned={handleTransitioned}
                        onRequiresInput={handleTransitionRequiresInput}
                        onError={handleTransitionError}
                      />
                    ) : (
                      <StatusLozenge
                        name={displayedStatus.name}
                        categoryKey={displayedStatus.categoryKey}
                      />
                    ))}

                  {display.showPriority && activeIssue.priority && (
                    <span
                      className="inline-flex items-center gap-1.5 h-7 px-2 rounded-[4px] border text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--ds-surface-sunken)',
                        borderColor: 'var(--ds-border)',
                        color: 'var(--ds-text)',
                      }}
                      title={`Priority: ${activeIssue.priority.name}`}
                    >
                      <PriorityIcon
                        name={activeIssue.priority.name}
                        iconUrl={activeIssue.priority.iconUrl}
                        size={14}
                      />
                      <span>{activeIssue.priority.name}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {canLogWork && (
                    <AdsButton
                      appearance="subtle"
                      spacing="compact"
                      onClick={handleOpenLogWork}
                      title={t('worklog.logWork')}
                      aria-label={t('worklog.logWork')}
                      iconBefore={
                        <Clock
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.85}
                          aria-hidden="true"
                        />
                      }
                    >
                      <span>{t('worklog.logWork')}</span>
                    </AdsButton>
                  )}

                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    className="gridline-subtle-trail"
                    onClick={handleJumpToComments}
                    title={t('comments.title')}
                    aria-label={
                      commentCount !== null
                        ? `${t('comments.title')} (${commentCount})`
                        : t('comments.title')
                    }
                    iconBefore={
                      <MessageSquare
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.85}
                        aria-hidden="true"
                      />
                    }
                  >
                    <span>{t('comments.title')}</span>
                    {commentCount !== null && (
                      <span
                        className="ml-1 tabular-nums text-[11px] font-semibold"
                        style={{ color: 'var(--ds-text-subtle)' }}
                      >
                        ({commentCount})
                      </span>
                    )}
                  </AdsButton>
                </div>
              </div>

              {pendingTransition && (
                <TransitionFormCard
                  pendingTransition={pendingTransition}
                  transitionValues={transitionValues}
                  setTransitionValues={setTransitionValues}
                  submitting={submittingTransition}
                  canSubmit={canSubmitPendingTransition}
                  onSubmit={() => void handleSubmitPendingTransition()}
                  onCancel={() => {
                    setPendingTransition(null);
                    setTransitionValues({});
                  }}
                />
              )}

              {actionNotice && (
                <AdsSectionMessage
                  appearance={actionNotice.isValidation ? 'warning' : 'error'}
                  actions={
                    actionNotice.isValidation && issueUrl
                      ? [
                          {
                            key: 'complete-in-jira',
                            label: 'Complete in Jira',
                            href: issueUrl,
                            onClick: handleOpenInJira,
                          },
                          {
                            key: 'dismiss',
                            label: 'Dismiss',
                            onClick: () => setActionNotice(null),
                          },
                        ]
                      : [
                          {
                            key: 'dismiss',
                            label: 'Dismiss',
                            onClick: () => setActionNotice(null),
                          },
                        ]
                  }
                >
                  <p className="m-0 text-[12px]">{actionNotice.message}</p>
                </AdsSectionMessage>
              )}
            </div>
          ) : loading ? (
            <div className="flex flex-col gap-2.5">
              <div className="qbrief-shimmer h-7 w-4/5 rounded-[4px]" />
              <div className="qbrief-shimmer h-8 w-28 rounded-[6px]" />
            </div>
          ) : null}

          {/* Prominent pending approval banner (JSM) */}
          {approvalEntries && approvalEntries.length > 0 && (
            <ApprovalBanner
              approvals={approvalEntries}
              answeringApproval={answeringApproval}
              onAnswerApproval={(approvalId, decision) =>
                void handleAnswerApproval(approvalId, decision)
              }
            />
          )}

          {/* Always-visible compact SLA strip (JSM) */}
          {display.showSlas && detail?.slas && detail.slas.length > 0 && (
            <section
              aria-label="SLAs"
              className={`rounded-[3px] border overflow-hidden px-3 ${
                detail.slas.length > 1
                  ? 'grid grid-cols-2 gap-x-4'
                  : 'divide-y divide-[var(--ds-border)]'
              }`}
              style={{
                backgroundColor: 'var(--ds-surface)',
                borderColor: 'var(--ds-border)',
              }}
            >
              {detail.slas.map((sla, idx, arr) => (
                <SlaBadge
                  key={sla.id || sla.name}
                  sla={sla}
                  className={
                    arr.length > 1 && idx >= 2 ? 'border-t border-[var(--ds-border)]' : ''
                  }
                />
              ))}
            </section>
          )}

          {/* Collapsible Details Accordion Card */}
          {activeIssue &&
            (display.showReporter ||
              display.showAssignee ||
              display.showDates ||
              display.showLabels ||
              Boolean(isJsmTicket && detail) ||
              Boolean(detail && displayedCustomFields.length > 0)) && (
              <section
                className="rounded-[3px] border overflow-hidden"
                style={{
                  backgroundColor: 'var(--ds-surface)',
                  borderColor: 'var(--ds-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setDetailsOpen((open) => !open)}
                  aria-expanded={detailsOpen}
                  className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left border-0 bg-transparent cursor-pointer transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-2px]"
                >
                  <span
                    className="text-[13px] font-semibold leading-[18px]"
                    style={{ color: 'var(--ds-text)' }}
                  >
                    Details
                  </span>
                  <ChevronRight
                    data-open={detailsOpen ? 'true' : undefined}
                    className="qbrief-chevron w-3.5 h-3.5 block shrink-0"
                    style={{ color: 'var(--ds-icon-subtle)' }}
                    aria-hidden="true"
                  />
                </button>

                <div className="qbrief-accordion" data-open={detailsOpen ? 'true' : undefined}>
                  <div className="qbrief-accordion-inner">
                    <dl
                      className="grid grid-cols-2 gap-x-4 gap-y-2 px-3 py-2 text-[14px] m-0 border-t"
                      style={{ borderColor: 'var(--ds-border)' }}
                    >
                      {display.showReporter && (
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <dt
                            className="text-[12px] font-medium leading-[16px]"
                            style={{ color: 'var(--ds-text-subtle)' }}
                          >
                            Reporter
                          </dt>
                          <dd className="flex items-center gap-1.5 min-w-0 m-0 min-h-[20px]">
                            {detail?.reporter ? (
                              <>
                                <Avatar
                                  displayName={detail.reporter.displayName}
                                  avatarUrl={detail.reporter.avatarUrl}
                                  size="xsmall"
                                />
                                <span
                                  className="truncate font-medium"
                                  style={{ color: 'var(--ds-text)' }}
                                >
                                  {detail.reporter.displayName}
                                </span>
                              </>
                            ) : (
                              <span style={{ color: 'var(--ds-text-subtlest)' }}>
                                {loading ? 'Loading…' : '-'}
                              </span>
                            )}
                          </dd>
                        </div>
                      )}

                      {display.showAssignee && (
                        <AssigneePicker
                          canAssign={canAssign}
                          reassignOpen={reassignOpen}
                          setReassignOpen={setReassignOpen}
                          reassignQuery={reassignQuery}
                          setReassignQuery={setReassignQuery}
                          reassignLoading={reassignLoading}
                          reassignResults={reassignResults}
                          assigning={assigning}
                          displayedAssignee={displayedAssignee}
                          currentUser={currentUser}
                          onAssign={(accountId, user) => void handleAssign(accountId, user)}
                        />
                      )}

                      {isJsmTicket && detail && (
                        <ParticipantsEditor
                          issueKey={issueKey}
                          participants={detail.participants ?? []}
                          loading={loading}
                          updating={updatingParticipants}
                          hasRowsBelow={Boolean(
                            display.showDates ||
                              display.showLabels ||
                              displayedCustomFields.length > 0,
                          )}
                          onAddParticipant={(accountId) => void handleAddParticipant(accountId)}
                          onRemoveParticipant={(accountId) =>
                            void handleRemoveParticipant(accountId)
                          }
                        />
                      )}

                      {display.showDates && (
                        <>
                          {(detail?.dueDate || canEdit) && (
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <dt
                                className="text-[12px] font-medium leading-[16px]"
                                style={{ color: 'var(--ds-text-subtle)' }}
                              >
                                {detail?.requestType ? t('detail.requestType') : t('detail.issueType')}
                              </dt>
                              <dd className="flex items-center gap-1.5 min-w-0 m-0 min-h-[20px]">
                                <IssueTypeIcon
                                  name={activeIssue.issueType.name}
                                  iconUrl={activeIssue.issueType.iconUrl}
                                  size={14}
                                />
                                <span
                                  className="truncate font-medium"
                                  style={{ color: 'var(--ds-text)' }}
                                  title={detail?.requestType ?? activeIssue.issueType.name}
                                >
                                  {detail?.requestType ?? activeIssue.issueType.name}
                                </span>
                              </dd>
                            </div>
                          )}

                          {(detail?.dueDate || canEdit) && (
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <dt
                                className="text-[12px] font-medium leading-[16px]"
                                style={{ color: 'var(--ds-text-subtle)' }}
                              >
                                {t('detail.dueDate')}
                              </dt>
                              <dd className="m-0 leading-[20px] flex items-center gap-1.5 min-w-0">
                                {editingDueDate && canEdit ? (
                                  <div
                                    className="flex items-center gap-1 min-w-0"
                                    onBlur={(e) => {
                                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                        if (updatingField) return;
                                        const nextVal = dueDateDraft.trim() || null;
                                        if (nextVal !== (detail?.dueDate ?? null)) {
                                          void handleUpdateDueDate(nextVal);
                                        } else {
                                          setEditingDueDate(false);
                                        }
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setEditingDueDate(false);
                                      }
                                    }}
                                  >
                                    <input
                                      type="date"
                                      aria-label={t('detail.dueDate')}
                                      value={dueDateDraft}
                                      disabled={updatingField}
                                      autoFocus
                                      onChange={(e) => setDueDateDraft(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          const nextVal = dueDateDraft.trim() || null;
                                          if (nextVal !== (detail?.dueDate ?? null)) {
                                            void handleUpdateDueDate(nextVal);
                                          } else {
                                            setEditingDueDate(false);
                                          }
                                        }
                                      }}
                                      className="h-6 px-1.5 rounded-[3px] border text-[12px] bg-[var(--ds-background-input)] text-[var(--ds-text)] border-[var(--ds-border-input)]"
                                    />
                                    {detail?.dueDate && (
                                      <button
                                        type="button"
                                        disabled={updatingField}
                                        onClick={() => void handleUpdateDueDate(null)}
                                        className="border-0 bg-transparent px-1 text-[11px] cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ds-border-focused,#388bff)] rounded-[2px]"
                                        style={{ color: 'var(--ds-text-subtlest)' }}
                                      >
                                        {t('common.clear')}
                                      </button>
                                    )}
                                  </div>
                                ) : detail?.dueDate ? (
                                  (() => {
                                    const d = new Date();
                                    const todayIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                                    const isOverdue =
                                      displayedStatus?.categoryKey !== 'done' &&
                                      detail.dueDate < todayIso;
                                    const content = (
                                      <Timestamp
                                        value={detail.dueDate}
                                        dateOnly
                                        className="max-w-full truncate leading-[20px]"
                                        style={
                                          isOverdue
                                            ? { color: 'var(--ds-text-danger)', fontWeight: 600 }
                                            : undefined
                                        }
                                      />
                                    );
                                    return canEdit ? (
                                      <button
                                        type="button"
                                        disabled={updatingField}
                                        onClick={() => {
                                          setDueDateDraft(detail.dueDate ?? '');
                                          setEditingDueDate(true);
                                        }}
                                        title={t('detail.editDueDate')}
                                        className="border-0 bg-transparent p-0 m-0 inline-flex items-center text-left cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ds-border-focused,#388bff)] rounded-[2px]"
                                        style={{ color: 'var(--ds-text)' }}
                                      >
                                        {content}
                                      </button>
                                    ) : (
                                      content
                                    );
                                  })()
                                ) : (
                                  <button
                                    type="button"
                                    disabled={updatingField}
                                    onClick={() => {
                                      setDueDateDraft('');
                                      setEditingDueDate(true);
                                    }}
                                    className="border-0 bg-transparent p-0 m-0 text-[12px] cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ds-border-focused,#388bff)] rounded-[2px]"
                                    style={{ color: 'var(--ds-text-subtlest)' }}
                                  >
                                    {t('detail.addDate')}
                                  </button>
                                )}
                              </dd>
                            </div>
                          )}

                          <div className="flex flex-col gap-0.5 min-w-0">
                            <dt
                              className="text-[12px] font-medium leading-[16px]"
                              style={{ color: 'var(--ds-text-subtle)' }}
                            >
                              Created
                            </dt>
                            <dd
                              className="truncate m-0 leading-[20px]"
                              style={{ color: 'var(--ds-text)' }}
                            >
                              <Timestamp
                                value={activeIssue.created}
                                fallback="-"
                                className="max-w-full truncate leading-[20px]"
                              />
                            </dd>
                          </div>

                          <div className="flex flex-col gap-0.5 min-w-0">
                            <dt
                              className="text-[12px] font-medium leading-[16px]"
                              style={{ color: 'var(--ds-text-subtle)' }}
                            >
                              Updated
                            </dt>
                            <dd
                              className="truncate m-0 leading-[20px]"
                              style={{ color: 'var(--ds-text)' }}
                            >
                              <Timestamp
                                value={activeIssue.updated}
                                fallback="-"
                                className="max-w-full truncate leading-[20px]"
                              />
                            </dd>
                          </div>
                        </>
                      )}

                      {display.showLabels && (
                        <LabelsEditor
                          labels={detail?.labels ?? null}
                          loading={loading}
                          canEdit={canEdit}
                          updatingField={updatingField}
                          hasRowsAbove={Boolean(
                            display.showReporter ||
                              display.showAssignee ||
                              Boolean(isJsmTicket && detail) ||
                              display.showDates,
                          )}
                          onUpdateLabels={(next) => void handleUpdateLabels(next)}
                        />
                      )}

                      {detail && (
                        <CustomFieldsGrid
                          fields={displayedCustomFields}
                          hasDividerAbove={Boolean(
                            display.showReporter ||
                              display.showAssignee ||
                              display.showDates ||
                              display.showLabels,
                          )}
                          canEdit={canEdit}
                          editingCustomFieldId={editingCustomFieldId}
                          setEditingCustomFieldId={setEditingCustomFieldId}
                          customFieldDraft={customFieldDraft}
                          setCustomFieldDraft={setCustomFieldDraft}
                          assetPickerQuery={assetPickerQuery}
                          setAssetPickerQuery={setAssetPickerQuery}
                          savingCustomField={savingCustomField}
                          loadingEditMeta={loadingEditMeta}
                          editMetaFields={editMetaFields}
                          assetLabels={assetLabels}
                          fieldAssetIds={fieldAssetIds}
                          copiedFieldId={copiedFieldId}
                          onStartEdit={(id, kind, value) =>
                            void startEditingCustomField(id, kind, value)
                          }
                          onSaveUpdate={(id, kind, payload) =>
                            void saveCustomFieldUpdate(id, kind, payload)
                          }
                          onCopyField={(id, label, text) => {
                            void navigator.clipboard.writeText(text).then(() => {
                              setCopiedFieldId(id);
                              onNotify?.(`Copied ${label}`);
                              if (fieldCopyTimerRef.current !== null) {
                                window.clearTimeout(fieldCopyTimerRef.current);
                              }
                              fieldCopyTimerRef.current = window.setTimeout(() => {
                                setCopiedFieldId((cur) => (cur === id ? null : cur));
                              }, 1500);
                            });
                          }}
                        />
                      )}
                      {detail?.timeTracking &&
                        (detail.timeTracking.timeSpent ||
                          detail.timeTracking.originalEstimate ||
                          detail.timeTracking.remainingEstimate) &&
                        (() => {
                          const tt = detail.timeTracking;
                          const spentSec = tt.timeSpentSeconds ?? 0;
                          const remSec = tt.remainingEstimateSeconds ?? 0;
                          const origSec = tt.originalEstimateSeconds ?? 0;
                          const totalSec = Math.max(origSec, spentSec + remSec);
                          const pct =
                            totalSec > 0 ? Math.min(100, Math.round((spentSec / totalSec) * 100)) : 0;
                          const overEstimate = origSec > 0 && spentSec > origSec;
                          return (
                            <div className="col-span-2 flex flex-col gap-1 min-w-0">
                              <dt
                                className="text-[12px] font-medium leading-[16px]"
                                style={{ color: 'var(--ds-text-subtle)' }}
                              >
                                {t('worklog.timeTracking')}
                              </dt>
                              <dd className="m-0 flex flex-col gap-1">
                                {totalSec > 0 && (
                                  <div
                                    className="h-1.5 w-full rounded-full overflow-hidden"
                                    style={{ backgroundColor: 'var(--ds-background-neutral)' }}
                                    aria-hidden="true"
                                  >
                                    <div
                                      className="h-full rounded-full transition-all"
                                      style={{
                                        width: `${pct}%`,
                                        backgroundColor: overEstimate
                                          ? 'var(--ds-background-danger-bold, #c9372c)'
                                          : 'var(--ds-background-brand-bold, #0c66e4)',
                                      }}
                                    />
                                  </div>
                                )}
                                <div
                                  className="flex items-center justify-between gap-2 text-[11.5px] tabular-nums flex-wrap"
                                  style={{ color: 'var(--ds-text-subtle)' }}
                                >
                                  <span style={{ color: 'var(--ds-text)' }} className="font-medium">
                                    {tt.timeSpent
                                      ? t('worklog.logged', { time: tt.timeSpent })
                                      : '0m logged'}
                                  </span>
                                  <span>
                                    {tt.remainingEstimate
                                      ? t('worklog.remaining', { time: tt.remainingEstimate })
                                      : tt.originalEstimate
                                        ? t('worklog.estimated', { time: tt.originalEstimate })
                                        : null}
                                  </span>
                                </div>
                              </dd>
                            </div>
                          );
                        })()}
                    </dl>
                  </div>
                </div>
              </section>
            )}

          {/* Collapsible Description */}
          <section className="flex flex-col">
            <h2 className="m-0">
              <button
                type="button"
                onClick={() => setDescriptionOpen((open) => !open)}
                aria-expanded={descriptionOpen}
                className="w-full flex items-center justify-between gap-2 py-1 -mx-1 px-1 rounded-[3px] text-left border-0 bg-transparent cursor-pointer transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-2px]"
              >
                <span
                  className="text-[14px] font-semibold leading-[20px]"
                  style={{ color: 'var(--ds-text)' }}
                >
                  {t('detail.description')}
                </span>
                <ChevronRight
                  data-open={descriptionOpen ? 'true' : undefined}
                  className="qbrief-chevron w-4 h-4 block shrink-0"
                  style={{ color: 'var(--ds-icon-subtle)' }}
                  aria-hidden="true"
                />
              </button>
            </h2>

            <div className="qbrief-accordion" data-open={descriptionOpen ? 'true' : undefined}>
              <div className="qbrief-accordion-inner">
                <div className="pt-1.5">
                  {loading && !detail ? (
                    <div className="flex flex-col gap-1.5">
                      <div className="qbrief-shimmer h-3.5 w-full rounded-[3px]" />
                      <div className="qbrief-shimmer h-3.5 w-5/6 rounded-[3px]" />
                      <div className="qbrief-shimmer h-3.5 w-2/3 rounded-[3px]" />
                    </div>
                  ) : (
                    <div className="text-[13px] leading-[20px]" style={{ color: 'var(--ds-text)' }}>
                      <AdfRenderer
                        value={detail?.description ?? null}
                        emptyText={t('detail.noDescription')}
                        attachments={detail?.attachments}
                        contextCreated={detail?.created}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {display.showRelatedIssues && detail && (
            <RelatedIssuesSection
              parent={detail.parent}
              subtasks={detail.subtasks}
              childIssues={detail.childIssues}
              linkedIssues={detail.linkedIssues}
              siteBaseUrl={siteBaseUrl}
              onNavigateIssue={onNavigateIssue}
            />
          )}

          {display.showAttachments &&
            detail &&
            ((detail.attachments && detail.attachments.length > 0) || canAttach) && (
              <AttachmentGallery
                attachments={detail.attachments ?? []}
                issueUrl={issueUrl}
                canUpload={canAttach}
                uploading={uploadingAttachment}
                onUploadFiles={(files) => void handleUploadAttachments(files)}
                labels={{
                  attachments: t('attachments.title'),
                  previewImage: t('attachments.previewImage'),
                  openInJira: t('common.openInJira'),
                  closePreview: t('attachments.closePreview'),
                  previousImage: t('attachments.previousImage'),
                  nextImage: t('attachments.nextImage'),
                  previewUnavailable: t('attachments.previewUnavailable'),
                  uploadAttachment: t('detail.uploadAttachment'),
                  uploadingAttachment: t('detail.uploadingAttachment'),
                }}
              />
            )}

          <IssueActivitySection
            sectionRef={commentsSectionRef}
            issueKey={issueKey}
            issueUrl={issueUrl}
            detail={detail}
            loading={loading}
            isJsmTicket={isJsmTicket}
            canComment={canComment}
            canLogWork={canLogWork}
            commentContextLoading={commentContextLoading}
            initialDraft={initialDraft}
            currentUser={currentUser}
            commentCount={commentCount}
            commentFilter={commentFilter}
            setCommentFilter={setCommentFilter}
            commentOrder={commentOrder}
            onToggleOrder={() =>
              setCommentOrder((order) => (order === 'oldest' ? 'newest' : 'oldest'))
            }
            activityTab={activityTab}
            onSelectActivityTab={handleSelectActivityTab}
            activityLoading={activityLoading}
            activityError={activityError}
            onRetryActivity={() => void loadActivityForTab(activityTab)}
            displayedComments={displayedComments}
            sortedHistory={sortedHistory}
            sortedWorklogs={sortedWorklogs}
            sortedApprovals={sortedApprovals}
            unifiedActivity={unifiedActivity}
            answeringApproval={answeringApproval}
            copiedCommentId={copiedCommentId}
            editingCommentId={editingCommentId}
            setEditingCommentId={setEditingCommentId}
            confirmDeleteCommentId={confirmDeleteCommentId}
            setConfirmDeleteCommentId={setConfirmDeleteCommentId}
            deletingCommentId={deletingCommentId}
            onCommentAdded={handleCommentAdded}
            onCommentUpdated={handleCommentUpdated}
            onDeleteComment={(commentId) => void handleDeleteComment(commentId)}
            onCopyCommentLink={(commentId, commentUrl) => {
              void navigator.clipboard.writeText(commentUrl).then(() => {
                setCopiedCommentId(commentId);
                if (commentCopyTimerRef.current !== null) {
                  window.clearTimeout(commentCopyTimerRef.current);
                }
                commentCopyTimerRef.current = window.setTimeout(() => {
                  setCopiedCommentId((cur) => (cur === commentId ? null : cur));
                }, 1500);
              });
            }}
            onAnswerApproval={(approvalId, decision) =>
              void handleAnswerApproval(approvalId, decision)
            }
            logWorkOpen={logWorkOpen}
            setLogWorkOpen={setLogWorkOpen}
            editingWorklogId={editingWorklogId}
            setEditingWorklogId={setEditingWorklogId}
            confirmDeleteWorklogId={confirmDeleteWorklogId}
            setConfirmDeleteWorklogId={setConfirmDeleteWorklogId}
            deletingWorklogId={deletingWorklogId}
            onWorklogAdded={handleWorklogAdded}
            onWorklogUpdated={handleWorklogUpdated}
            onDeleteWorklog={(worklogId) => void handleDeleteWorklog(worklogId)}
          />
        </div>
      </main>
    </div>
  );
}
