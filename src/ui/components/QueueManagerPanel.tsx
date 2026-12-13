import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Compass, ListFilter, Loader2, Plus, Star } from 'lucide-react';
import type { JiraFilter } from '../../core/api/jira.ts';
import { validateJql } from '../../core/api/jql.ts';
import type { JsmDiscoveryResult, JsmQueueInfo } from '../../core/api/jsm.ts';
import { useI18n } from '../../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import { updateLocalState, updateSyncConfig } from '../../core/storage/repo.ts';
import type {
  QueueConfig,
  QueueSnapshot,
  SyncStorageSchema,
} from '../../core/storage/schema.ts';
import { AdsIconButton } from './ads/index.ts';
import { ConfiguredQueueList } from './queue-manager/ConfiguredQueueList.tsx';
import { JsmDiscoverySubPanel } from './queue-manager/JsmDiscoverySubPanel.tsx';
import {
  appendUpdatedBound,
  EMPTY_DRAFT,
  QueueEditorForm,
  type QueueDraft,
} from './queue-manager/QueueEditorForm.tsx';
import { StarredFiltersSubPanel } from './queue-manager/StarredFiltersSubPanel.tsx';

export interface QueueManagerPanelProps {
  syncConfig: SyncStorageSchema;
  snapshots: Record<string, QueueSnapshot>;
  activeQueueId: string | null;
  onSelectQueue: (queueId: string) => void;
  onClose: () => void;
}

type ActiveSubPanel = 'none' | 'editor' | 'filters' | 'jsm';

function isJsmQueueConfigured(
  queues: readonly QueueConfig[],
  serviceDeskId: string,
  jsmQueueId: string,
): boolean {
  return queues.some(
    (q) =>
      q.kind === 'jsm_queue' &&
      q.serviceDeskId === serviceDeskId &&
      q.jsmQueueId === jsmQueueId,
  );
}

export function QueueManagerPanel({
  syncConfig,
  snapshots,
  activeQueueId,
  onSelectQueue,
  onClose,
}: QueueManagerPanelProps) {
  const { t } = useI18n();
  const [subPanel, setSubPanel] = useState<ActiveSubPanel>('none');
  const [draft, setDraft] = useState<QueueDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);

  // JSM Queue Discovery state
  const [discovering, setDiscovering] = useState(false);
  const [jsmResult, setJsmResult] = useState<JsmDiscoveryResult | null>(null);
  const [jsmError, setJsmError] = useState<string | null>(null);
  const [addingJsmKey, setAddingJsmKey] = useState<string | null>(null);

  // Starred Jira Filters state
  const [loadingFilters, setLoadingFilters] = useState(false);
  const [starredFilters, setStarredFilters] = useState<JiraFilter[] | null>(null);
  const [filtersError, setFiltersError] = useState<string | null>(null);
  const [addingFilterId, setAddingFilterId] = useState<string | null>(null);

  const connectedSiteId = syncConfig.site?.id ?? null;
  const validation = useMemo(
    () =>
      draft.kind === 'jql'
        ? validateJql(draft.jql)
        : { valid: true, warning: undefined, error: undefined },
    [draft.kind, draft.jql],
  );

  useEffect(() => {
    setJsmResult(null);
    setJsmError(null);
    setStarredFilters(null);
    setFiltersError(null);
    setSubPanel('none');
  }, [connectedSiteId]);

  const enabledCount = useMemo(
    () => syncConfig.queues.reduce((acc, q) => acc + (q.enabled ? 1 : 0), 0),
    [syncConfig.queues],
  );

  const openAddPanel = () => {
    setDraft(EMPTY_DRAFT);
    setSubPanel('editor');
  };

  const openEditPanel = (queue: QueueConfig) => {
    setDraft({
      id: queue.id,
      kind: queue.kind,
      name: queue.name,
      jql: queue.jql ?? '',
      enabled: queue.enabled,
      includeInBadge: queue.includeInBadge,
      notify: queue.notify,
    });
    setSubPanel('editor');
  };

  const closeSubPanel = () => {
    setSubPanel('none');
    setDraft(EMPTY_DRAFT);
  };

  const handleDiscoverFilters = async () => {
    if (!syncConfig.site) return;
    if (subPanel === 'filters' && !loadingFilters) {
      setSubPanel('none');
      return;
    }
    setSubPanel('filters');
    if (loadingFilters) return;
    setLoadingFilters(true);
    setFiltersError(null);

    try {
      const response = await sendRuntimeMessage<JiraFilter[]>({
        type: 'DISCOVER_FAVOURITE_FILTERS',
        siteId: syncConfig.site.id,
      });

      if (!response.ok) {
        setStarredFilters(null);
        setFiltersError(response.error.message || t('queueManager.filtersErrorFallback'));
        return;
      }

      setStarredFilters(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      setStarredFilters(null);
      setFiltersError(
        err instanceof Error ? err.message : 'Unexpected error while loading Jira filters.',
      );
    } finally {
      setLoadingFilters(false);
    }
  };

  const handleAddStarredFilter = async (filter: JiraFilter) => {
    if (!syncConfig.site || addingFilterId === filter.id) return;
    setAddingFilterId(filter.id);
    try {
      const siteId = syncConfig.site.id;
      const queueId = `${siteId}-filter-${filter.id}`;
      const safeJql = validateJql(filter.jql).valid ? filter.jql : appendUpdatedBound(filter.jql);
      let added = false;

      await updateSyncConfig((prev) => {
        if (prev.queues.some((q) => q.id === queueId)) {
          return prev;
        }
        added = true;
        const newQueue: QueueConfig = {
          id: queueId,
          siteId,
          kind: 'jql',
          name: filter.name,
          jql: safeJql,
          enabled: true,
          includeInBadge: true,
          notify: true,
        };
        return {
          ...prev,
          queues: [...prev.queues, newQueue],
        };
      });

      if (added) {
        void sendRuntimeMessage({ type: 'POLL_NOW', queueId });
      }
    } finally {
      setAddingFilterId(null);
    }
  };

  const handleDiscoverJsmQueues = async () => {
    if (!syncConfig.site) return;
    if (subPanel === 'jsm' && !discovering) {
      setSubPanel('none');
      return;
    }
    setSubPanel('jsm');
    if (discovering) return;
    setDiscovering(true);
    setJsmError(null);

    try {
      const response = await sendRuntimeMessage<JsmDiscoveryResult>({
        type: 'DISCOVER_JSM_QUEUES',
        siteId: syncConfig.site.id,
      });

      if (!response.ok) {
        setJsmResult(null);
        setJsmError(response.error.message || t('queueManager.jsmErrorFallback'));
        return;
      }

      setJsmResult(response.data);
    } catch (err) {
      setJsmResult(null);
      setJsmError(
        err instanceof Error ? err.message : 'Unexpected error while discovering JSM queues.',
      );
    } finally {
      setDiscovering(false);
    }
  };

  const handleAddJsmQueue = async (queue: JsmQueueInfo) => {
    if (!syncConfig.site) return;
    const key = `${queue.serviceDeskId}:${queue.id}`;
    if (addingJsmKey === key) return;

    setAddingJsmKey(key);
    try {
      const siteId = syncConfig.site.id;
      let addedQueueId: string | undefined;
      await updateSyncConfig((prev) => {
        if (isJsmQueueConfigured(prev.queues, queue.serviceDeskId, queue.id)) {
          return prev;
        }
        addedQueueId = `${siteId}-jsm-${queue.serviceDeskId}-${queue.id}`;
        const newQueue: QueueConfig = {
          id: addedQueueId,
          siteId,
          kind: 'jsm_queue',
          name: queue.name,
          serviceDeskId: queue.serviceDeskId,
          jsmQueueId: queue.id,
          ...(queue.jql ? { jql: queue.jql } : {}),
          enabled: true,
          includeInBadge: true,
          notify: true,
        };
        return {
          ...prev,
          queues: [...prev.queues, newQueue],
        };
      });

      if (addedQueueId) {
        void sendRuntimeMessage({ type: 'POLL_NOW', queueId: addedQueueId });
      }
    } finally {
      setAddingJsmKey(null);
    }
  };

  const handleToggleQueueField = async (
    queueId: string,
    field: 'enabled' | 'includeInBadge' | 'notify',
  ) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      queues: prev.queues.map((q) => (q.id === queueId ? { ...q, [field]: !q[field] } : q)),
    }));
    if (field === 'enabled') {
      const updatedQueue = next.queues.find((q) => q.id === queueId);
      if (updatedQueue?.enabled) {
        void sendRuntimeMessage({ type: 'POLL_NOW', queueId });
      }
    }
  };

  const handleMoveQueue = async (queueId: string, direction: -1 | 1) => {
    await updateSyncConfig((prev) => {
      const index = prev.queues.findIndex((q) => q.id === queueId);
      const targetIndex = index + direction;
      if (index < 0 || targetIndex < 0 || targetIndex >= prev.queues.length) {
        return prev;
      }
      const nextQueues = [...prev.queues];
      const [moved] = nextQueues.splice(index, 1);
      nextQueues.splice(targetIndex, 0, moved);
      return {
        ...prev,
        queues: nextQueues,
      };
    });
  };

  const handleDeleteQueue = async (queueId: string) => {
    await updateSyncConfig((prev) => ({
      ...prev,
      queues: prev.queues.filter((q) => q.id !== queueId),
      ui: {
        ...prev.ui,
        defaultQueueId: prev.ui.defaultQueueId === queueId ? null : prev.ui.defaultQueueId,
      },
    }));
    await updateLocalState((prev) => {
      if (!(queueId in prev.snapshots)) {
        return prev;
      }
      const nextSnapshots = { ...prev.snapshots };
      delete nextSnapshots[queueId];
      return { ...prev, snapshots: nextSnapshots };
    });
    if (draft.id === queueId) {
      closeSubPanel();
    }
  };

  const handleSaveDraft = async () => {
    const trimmedName = draft.name.trim();
    const trimmedJql = draft.jql.trim();
    if (!trimmedName || (draft.kind === 'jql' && !validation.valid)) {
      return;
    }

    setSaving(true);
    try {
      const siteId = syncConfig.site?.id ?? 'default';
      const existingQueue = draft.id ? syncConfig.queues.find((q) => q.id === draft.id) : null;
      const jqlChanged = Boolean(
        existingQueue && existingQueue.kind === 'jql' && (existingQueue.jql ?? '') !== trimmedJql,
      );
      let savedQueueId = draft.id ?? '';

      await updateSyncConfig((prev) => {
        if (draft.id) {
          return {
            ...prev,
            queues: prev.queues.map((q) =>
              q.id === draft.id
                ? {
                    ...q,
                    name: trimmedName,
                    ...(q.kind === 'jql' ? { jql: trimmedJql } : {}),
                    enabled: draft.enabled,
                    includeInBadge: draft.includeInBadge,
                    notify: draft.notify,
                  }
                : q,
            ),
          };
        }

        savedQueueId = `${siteId}-q-${Date.now().toString(36)}`;
        const newQueue: QueueConfig = {
          id: savedQueueId,
          siteId,
          kind: 'jql',
          name: trimmedName,
          jql: trimmedJql,
          enabled: draft.enabled,
          includeInBadge: draft.includeInBadge,
          notify: draft.notify,
        };

        return {
          ...prev,
          queues: [...prev.queues, newQueue],
        };
      });

      if (jqlChanged && draft.id) {
        const changedId = draft.id;
        await updateLocalState((prev) => {
          if (!(changedId in prev.snapshots)) {
            return prev;
          }
          const nextSnapshots = { ...prev.snapshots };
          delete nextSnapshots[changedId];
          return { ...prev, snapshots: nextSnapshots };
        });
      }

      closeSubPanel();
      if (draft.enabled && savedQueueId) {
        void sendRuntimeMessage({ type: 'POLL_NOW', queueId: savedQueueId });
      }
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (subPanel !== 'none') {
        closeSubPanel();
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [subPanel, onClose]);

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Header (46px, aligns with right pane header) */}
      <header
        className="h-[46px] flex items-center justify-between gap-1 px-[var(--rail-inset)] border-b shrink-0"
        style={{
          backgroundColor: 'var(--ds-surface-sunken)',
          borderColor: 'var(--ds-border)',
        }}
      >
        <div className="flex items-center gap-1 min-w-0">
          <AdsIconButton
            appearance="subtle"
            spacing="compact"
            onClick={onClose}
            label={t('queueManager.backToIssues')}
            icon={<ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />}
          />
          <ListFilter
            className="w-3.5 h-3.5 shrink-0"
            strokeWidth={1.9}
            style={{ color: 'var(--ds-icon-brand)' }}
            aria-hidden="true"
          />
          <span className="text-[13px] font-semibold leading-none truncate">
            {t('queueManager.title')}
          </span>
          <span
            className="text-[10.5px] font-medium tabular-nums px-1.5 py-0.5 rounded-full shrink-0"
            style={{
              backgroundColor: 'var(--ds-background-neutral)',
              color: 'var(--ds-text-subtle)',
            }}
          >
            {syncConfig.queues.length}
          </span>
        </div>

        <AdsIconButton
          appearance={subPanel === 'editor' && !draft.id ? 'primary' : 'subtle'}
          spacing="compact"
          onClick={() => (subPanel === 'editor' && !draft.id ? closeSubPanel() : openAddPanel())}
          label="Add JQL queue"
          icon={<Plus className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />}
        />
      </header>

      {/* Quick Add / Discovery Strip */}
      <div
        className="grid grid-cols-3 gap-1 px-[var(--rail-inset)] py-2 border-b shrink-0"
        style={{
          backgroundColor: 'var(--ds-surface-sunken)',
          borderColor: 'var(--ds-border)',
        }}
      >
        <button
          type="button"
          aria-pressed={subPanel === 'editor'}
          onClick={() => (subPanel === 'editor' && !draft.id ? closeSubPanel() : openAddPanel())}
          className="h-7 px-1.5 rounded-[6px] border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
          style={{
            backgroundColor:
              subPanel === 'editor' ? 'var(--ds-background-selected)' : 'var(--ds-surface)',
            borderColor:
              subPanel === 'editor' ? 'var(--ds-border-selected)' : 'var(--ds-border)',
            color: subPanel === 'editor' ? 'var(--ds-text-selected)' : 'var(--ds-text)',
          }}
        >
          <Plus className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{t('queueManager.jql')}</span>
        </button>

        <button
          type="button"
          disabled={!syncConfig.site}
          aria-pressed={subPanel === 'filters'}
          onClick={() => void handleDiscoverFilters()}
          className="h-7 px-1.5 rounded-[6px] border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
          style={{
            backgroundColor:
              subPanel === 'filters' ? 'var(--ds-background-selected)' : 'var(--ds-surface)',
            borderColor:
              subPanel === 'filters' ? 'var(--ds-border-selected)' : 'var(--ds-border)',
            color: subPanel === 'filters' ? 'var(--ds-text-selected)' : 'var(--ds-text)',
          }}
        >
          {loadingFilters ? (
            <Loader2 className="w-3 h-3 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Star className="w-3 h-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          )}
          <span>{t('queueManager.filters')}</span>
        </button>

        <button
          type="button"
          disabled={!syncConfig.site}
          aria-pressed={subPanel === 'jsm'}
          onClick={() => void handleDiscoverJsmQueues()}
          className="h-7 px-1.5 rounded-[6px] border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
          style={{
            backgroundColor:
              subPanel === 'jsm' ? 'var(--ds-background-selected)' : 'var(--ds-surface)',
            borderColor: subPanel === 'jsm' ? 'var(--ds-border-selected)' : 'var(--ds-border)',
            color: subPanel === 'jsm' ? 'var(--ds-text-selected)' : 'var(--ds-text)',
          }}
        >
          {discovering ? (
            <Loader2 className="w-3 h-3 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Compass className="w-3 h-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          )}
          <span>{t('queueManager.jsm')}</span>
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="qbrief-scroll-shadows flex-1 overflow-y-auto min-h-0">
        {subPanel === 'editor' && (
          <QueueEditorForm
            draft={draft}
            setDraft={setDraft}
            validation={validation}
            saving={saving}
            onSave={() => void handleSaveDraft()}
            onClose={closeSubPanel}
          />
        )}

        {subPanel === 'filters' && (
          <StarredFiltersSubPanel
            siteId={syncConfig.site?.id}
            queues={syncConfig.queues}
            loading={loadingFilters}
            filters={starredFilters}
            error={filtersError}
            addingFilterId={addingFilterId}
            onAddFilter={(filter) => void handleAddStarredFilter(filter)}
            onClose={closeSubPanel}
          />
        )}

        {subPanel === 'jsm' && (
          <JsmDiscoverySubPanel
            queues={syncConfig.queues}
            discovering={discovering}
            result={jsmResult}
            error={jsmError}
            addingJsmKey={addingJsmKey}
            onAddQueue={(queue) => void handleAddJsmQueue(queue)}
            onClose={closeSubPanel}
          />
        )}

        <ConfiguredQueueList
          queues={syncConfig.queues}
          snapshots={snapshots}
          activeQueueId={activeQueueId}
          editingQueueId={subPanel === 'editor' ? draft.id : null}
          onSelectQueue={onSelectQueue}
          onToggleField={(queueId, field) => void handleToggleQueueField(queueId, field)}
          onMoveQueue={(queueId, direction) => void handleMoveQueue(queueId, direction)}
          onEditQueue={openEditPanel}
          onDeleteQueue={(queueId) => void handleDeleteQueue(queueId)}
        />
      </div>

      {/* Footer (30px, aligns with Issues view footer) */}
      <footer
        className="h-[30px] flex items-center justify-between gap-2 px-[var(--rail-inset)] border-t text-[11px] shrink-0"
        style={{
          backgroundColor: 'var(--ds-surface-sunken)',
          borderColor: 'var(--ds-border)',
          color: 'var(--ds-text-subtlest)',
        }}
      >
        <span className="tabular-nums">
          {enabledCount} of {syncConfig.queues.length} enabled
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-[11px] font-semibold bg-transparent border-0 p-0 rounded-[3px] cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
          style={{ color: 'var(--ds-link)' }}
        >
          Done
        </button>
      </footer>
    </div>
  );
}
