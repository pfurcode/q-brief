import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Compass,
  Database,
  Download,
  FileSearch,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DiscoveredCustomField } from '../core/api/customFields';
import { useI18n } from '../core/i18n/index.tsx';
import type { MessageKey } from '../core/i18n/messages.ts';
import { sendRuntimeMessage } from '../core/messaging/bus';
import { updateLocalState, updateSyncConfig } from '../core/storage/repo';
import {
  isValidCustomFieldId,
  mergeAssetLabels,
  mergeCustomFields,
  mergeFieldAssetIds,
  sanitizeAssetLabels,
  sanitizeCustomFields,
  sanitizeFieldAssetIds,
  type CustomFieldConfig,
  type CustomFieldKind,
  type LocalStorageSchema,
  type SyncStorageSchema,
} from '../core/storage/schema';
import {
  AdsButton,
  AdsIconButton,
  AdsLozenge,
  AdsSectionMessage,
  AdsTextField,
  type AdsLozengeAppearance,
} from '../ui/components/ads';

interface CustomFieldsSectionProps {
  syncConfig: SyncStorageSchema;
  localState: LocalStorageSchema;
  onSyncConfigChange: (next: SyncStorageSchema) => void;
  onOpenConnection?: () => void;
}

const KIND_LABEL_KEYS: Record<CustomFieldKind, MessageKey> = {
  assets: 'customFields.kind.assets',
  text: 'customFields.kind.text',
  select: 'customFields.kind.select',
  multiselect: 'customFields.kind.multiselect',
  user: 'customFields.kind.user',
  date: 'customFields.kind.date',
  number: 'customFields.kind.number',
  other: 'customFields.kind.other',
};

const KIND_APPEARANCE: Record<CustomFieldKind, AdsLozengeAppearance> = {
  assets: 'new',
  select: 'inprogress',
  multiselect: 'inprogress',
  user: 'default',
  date: 'default',
  number: 'default',
  text: 'default',
  other: 'default',
};

interface CustomFieldsPackPayload {
  schemaVersion: 1;
  kind?: string;
  exportedAt?: string;
  customFields?: unknown;
  assetLabels?: unknown;
  fieldAssetIds?: unknown;
  assetsWorkspaceId?: unknown;
  // Also accept JiraX local-database lookup tables for smooth migration
  dataFields?: Array<{ id?: string; label?: string; enabled?: boolean }>;
  solutionGroups?: Record<string, unknown>;
  affectedServices?: Record<string, unknown>;
  externalSolutionGroups?: Record<string, unknown>;
}

export function CustomFieldsSection({
  syncConfig,
  localState,
  onSyncConfigChange,
  onOpenConnection,
}: CustomFieldsSectionProps) {
  const { t } = useI18n();
  const [discovering, setDiscovering] = useState(false);
  const [syncingAssets, setSyncingAssets] = useState(false);
  const [inspectingIssue, setInspectingIssue] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredCustomField[] | null>(null);
  const [discoverySource, setDiscoverySource] = useState<'site' | 'issue'>('site');
  const [searchQuery, setSearchQuery] = useState('');
  const [assetsOnly, setAssetsOnly] = useState(false);
  const [sampleIssueKey, setSampleIssueKey] = useState('');
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualId, setManualId] = useState('');
  const [manualLabel, setManualLabel] = useState('');
  const [manualKind, setManualKind] = useState<CustomFieldKind>('assets');
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmRemoveFieldId, setConfirmRemoveFieldId] = useState<string | null>(null);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const customFields = useMemo(
    () => syncConfig.customFields ?? [],
    [syncConfig.customFields],
  );
  const enabledCount = useMemo(
    () => customFields.reduce((acc, f) => acc + (f.enabled ? 1 : 0), 0),
    [customFields],
  );
  const configuredIds = useMemo(
    () => new Set(customFields.map((f) => f.id)),
    [customFields],
  );
  const assetLabelCount = useMemo(
    () => Object.keys(localState.assetLabels ?? {}).length,
    [localState.assetLabels],
  );
  const enabledAssetsFieldCount = useMemo(
    () => customFields.filter((f) => f.enabled && f.kind === 'assets').length,
    [customFields],
  );

  const connectedSiteId = syncConfig.site?.id ?? null;
  useEffect(() => {
    setDiscovered(null);
    setSearchQuery('');
    setStatusMessage(null);
  }, [connectedSiteId]);

  const filteredDiscovered = useMemo(() => {
    if (!discovered) return [];
    const q = searchQuery.trim().toLowerCase();
    return discovered.filter((field) => {
      if (assetsOnly && field.kind !== 'assets') return false;
      if (!q) return true;
      return field.name.toLowerCase().includes(q) || field.id.toLowerCase().includes(q);
    });
  }, [discovered, searchQuery, assetsOnly]);

  const assetsDiscoveredCount = useMemo(
    () => (discovered ? discovered.filter((f) => f.kind === 'assets').length : 0),
    [discovered],
  );

  const saveFields = async (nextFields: CustomFieldConfig[]) => {
    const next = await updateSyncConfig((prev) => ({
      ...prev,
      customFields: sanitizeCustomFields(nextFields),
    }));
    onSyncConfigChange(next);
  };

  const handleDiscoverFields = async () => {
    if (!syncConfig.site || discovering) return;
    setDiscovering(true);
    setStatusMessage(null);
    try {
      const response = await sendRuntimeMessage<DiscoveredCustomField[]>({
        type: 'DISCOVER_CUSTOM_FIELDS',
        siteId: syncConfig.site.id,
      });
      if (!response.ok) {
        setStatusMessage({
          kind: 'error',
          text: response.error.message || 'Could not discover custom fields.',
        });
        return;
      }
      const list = Array.isArray(response.data) ? response.data : [];
      setDiscovered(list);
      setDiscoverySource('site');
      setAssetsOnly(false);
      setStatusMessage({
        kind: 'success',
        text:
          list.length === 0
            ? 'No custom fields were returned for your account.'
            : `Found ${list.length} custom ${list.length === 1 ? 'field' : 'fields'}. Pick the ones you want to display.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unexpected error while discovering fields.',
      });
    } finally {
      setDiscovering(false);
    }
  };

  const handleInspectIssue = async () => {
    const trimmed = sampleIssueKey.trim().toUpperCase();
    if (!syncConfig.site || !trimmed || inspectingIssue) return;
    setInspectingIssue(true);
    setStatusMessage(null);
    try {
      const response = await sendRuntimeMessage<DiscoveredCustomField[]>({
        type: 'DISCOVER_ISSUE_CUSTOM_FIELDS',
        issueKey: trimmed,
      });
      if (!response.ok) {
        setStatusMessage({
          kind: 'error',
          text: response.error.message || `Could not inspect ${trimmed}.`,
        });
        return;
      }
      const list = Array.isArray(response.data) ? response.data : [];
      setDiscovered(list);
      setDiscoverySource('issue');
      setAssetsOnly(false);
      setStatusMessage({
        kind: 'success',
        text:
          list.length === 0
            ? `No custom fields found on ${trimmed}.`
            : `Found ${list.length} custom ${list.length === 1 ? 'field' : 'fields'} on ${trimmed} (populated fields listed first).`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unexpected error while inspecting issue.',
      });
    } finally {
      setInspectingIssue(false);
    }
  };

  const handleAddDiscovered = async (field: DiscoveredCustomField) => {
    if (configuredIds.has(field.id)) return;
    await saveFields([
      ...customFields,
      {
        id: field.id,
        label: field.name,
        kind: field.kind,
        enabled: true,
        showInList: false,
      },
    ]);
  };

  const trimmedManualId = manualId.trim();
  const manualIdError = !trimmedManualId
    ? null
    : !isValidCustomFieldId(trimmedManualId)
      ? 'Expected format customfield_12345'
      : configuredIds.has(trimmedManualId)
        ? 'Already added'
        : null;

  const handleManualAdd = async () => {
    if (!trimmedManualId || manualIdError) return;
    await saveFields([
      ...customFields,
      {
        id: trimmedManualId,
        label: manualLabel.trim() || trimmedManualId,
        kind: manualKind,
        enabled: true,
        showInList: false,
      },
    ]);
    setManualId('');
    setManualLabel('');
    setShowManualAdd(false);
    setStatusMessage({ kind: 'success', text: `Added ${trimmedManualId}.` });
  };

  const handleToggleEnabled = async (id: string) => {
    await saveFields(
      customFields.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f)),
    );
  };

  const handleRenameField = async (id: string, nextLabel: string) => {
    const trimmed = nextLabel.trim();
    if (!trimmed) return;
    await saveFields(
      customFields.map((f) => (f.id === id ? { ...f, label: trimmed } : f)),
    );
  };

  const handleRemoveField = async (id: string) => {
    await saveFields(customFields.filter((f) => f.id !== id));
  };

  const handleExportPack = () => {
    const payload = {
      schemaVersion: 1,
      kind: 'q-brief-custom-fields',
      exportedAt: new Date().toISOString(),
      customFields,
      assetLabels: localState.assetLabels ?? {},
      fieldAssetIds: localState.fieldAssetIds ?? {},
      ...(localState.assetsWorkspaceId ? { assetsWorkspaceId: localState.assetsWorkspaceId } : {}),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'q-brief-custom-fields.json';
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage({
      kind: 'success',
      text: `Exported ${customFields.length} custom field(s) and ${assetLabelCount} Assets label(s).`,
    });
  };

  const handleSyncAssets = async () => {
    if (!syncConfig.site || syncingAssets || enabledAssetsFieldCount === 0) return;
    setSyncingAssets(true);
    setStatusMessage(null);
    try {
      const response = await sendRuntimeMessage<{
        resolvedCount: number;
        totalLabels: number;
        scannedFields: number;
        forbidden: boolean;
      }>({
        type: 'SYNC_ASSETS_FIELDS',
      });
      if (!response.ok) {
        setStatusMessage({
          kind: 'error',
          text: response.error.message || 'Could not sync Assets labels.',
        });
        return;
      }
      const { resolvedCount, totalLabels, scannedFields, forbidden } = response.data;
      if (forbidden && resolvedCount === 0) {
        setStatusMessage({
          kind: 'error',
          text: 'No Assets API access (403). Ask an admin to run Sync Assets and Export, then Import the file here.',
        });
      } else {
        setStatusMessage({
          kind: 'success',
          text: `Synced ${resolvedCount} new Assets label(s) across ${scannedFields} field(s) (${totalLabels} total cached). Ready to Export.`,
        });
      }
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unexpected error while syncing Assets.',
      });
    } finally {
      setSyncingAssets(false);
    }
  };

  const handleImportPack = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as CustomFieldsPackPayload;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON file.');
      }

      const incomingFieldsRaw: CustomFieldConfig[] = [];
      if (Array.isArray(parsed.customFields)) {
        incomingFieldsRaw.push(...sanitizeCustomFields(parsed.customFields));
      } else if (Array.isArray(parsed.dataFields)) {
        incomingFieldsRaw.push(
          ...sanitizeCustomFields(
            parsed.dataFields.map((f) => ({
              id: f?.id ?? '',
              label: f?.label ?? f?.id ?? '',
              kind: 'other' as const,
              enabled: f?.enabled ?? true,
              showInList: false,
            })),
          ),
        );
      }

      const incomingAssetsRaw: Record<string, string> = {
        ...sanitizeAssetLabels(parsed.solutionGroups),
        ...sanitizeAssetLabels(parsed.affectedServices),
        ...sanitizeAssetLabels(parsed.externalSolutionGroups),
        ...sanitizeAssetLabels(parsed.assetLabels),
      };

      const incomingFieldAssetIds = sanitizeFieldAssetIds(parsed.fieldAssetIds);
      const rawWorkspaceId =
        typeof parsed.assetsWorkspaceId === 'string' ? parsed.assetsWorkspaceId.trim() : '';
      const incomingWorkspaceId =
        rawWorkspaceId && /^[A-Za-z0-9_-]+$/.test(rawWorkspaceId) ? rawWorkspaceId : null;

      const incomingAssetCount = Object.keys(incomingAssetsRaw).length;
      if (
        incomingFieldsRaw.length === 0 &&
        incomingAssetCount === 0 &&
        Object.keys(incomingFieldAssetIds).length === 0
      ) {
        throw new Error('No custom fields or Assets labels found in this JSON file.');
      }

      if (incomingFieldsRaw.length > 0) {
        const mergedFields = mergeCustomFields(customFields, incomingFieldsRaw);
        await saveFields(mergedFields);
      }

      if (
        incomingAssetCount > 0 ||
        Object.keys(incomingFieldAssetIds).length > 0 ||
        incomingWorkspaceId
      ) {
        await updateLocalState((prev) => ({
          ...prev,
          ...(incomingAssetCount > 0
            ? {
                assetLabels: mergeAssetLabels(prev.assetLabels, incomingAssetsRaw),
                assetsLookupForbidden: false,
              }
            : {}),
          ...(Object.keys(incomingFieldAssetIds).length > 0
            ? { fieldAssetIds: mergeFieldAssetIds(prev.fieldAssetIds, incomingFieldAssetIds) }
            : {}),
          ...(incomingWorkspaceId && !prev.assetsWorkspaceId
            ? { assetsWorkspaceId: incomingWorkspaceId }
            : {}),
        }));
      }

      setStatusMessage({
        kind: 'success',
        text: `Imported ${incomingFieldsRaw.length} custom field(s) and ${incomingAssetCount} Assets label(s) (merged with existing setup).`,
      });

      if (syncConfig.site && incomingFieldsRaw.some((f) => f.enabled && f.showInList)) {
        void sendRuntimeMessage({ type: 'POLL_NOW' });
      }
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to import custom fields file.',
      });
    }
  };

  const handleClearAssetCache = async () => {
    await updateLocalState((prev) => ({
      ...prev,
      assetLabels: {},
      fieldAssetIds: {},
      assetsWorkspaceId: null,
      assetsLookupForbidden: false,
    }));
    setStatusMessage({
      kind: 'success',
      text: 'Cleared cached Assets labels.',
    });
  };

  return (
    <section className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] px-[var(--options-card-inset)] py-5 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <SlidersHorizontal className="w-4 h-4 shrink-0 text-[var(--ds-icon-brand,#0c66e4)]" />
          <h2 className="text-[15px] font-semibold text-[var(--ds-text,#172b4d)] m-0">
            {t('customFields.title')}
          </h2>
          {customFields.length > 0 ? (
            <AdsLozenge appearance={enabledCount > 0 ? 'success' : 'default'}>
              {t('spaces.countBadge', { enabled: enabledCount, total: customFields.length })}
            </AdsLozenge>
          ) : (
            <AdsLozenge appearance="default">{t('customFields.onDemand')}</AdsLozenge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
          <AdsButton
            appearance="subtle"
            spacing="compact"
            className="gridline-subtle-lead sm:ml-0"
            iconBefore={<Download className="w-3.5 h-3.5 shrink-0" />}
            isDisabled={customFields.length === 0 && assetLabelCount === 0}
            onClick={handleExportPack}
            title={t('customFields.exportTooltip')}
          >
            {t('common.export')}
          </AdsButton>
          <AdsButton
            appearance="subtle"
            spacing="compact"
            iconBefore={<Upload className="w-3.5 h-3.5 shrink-0" />}
            onClick={() => importInputRef.current?.click()}
            title={t('customFields.importTooltip')}
          >
            {t('common.import')}
          </AdsButton>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportPack(e)}
            className="hidden"
            aria-label={t('customFields.importAria')}
          />
          <AdsButton
            appearance="subtle"
            spacing="compact"
            iconBefore={<Plus className="w-3.5 h-3.5 shrink-0" />}
            onClick={() => setShowManualAdd((v) => !v)}
          >
            {t('customFields.manual')}
          </AdsButton>
          <AdsButton
            appearance="default"
            isLoading={discovering}
            isDisabled={!syncConfig.site || discovering}
            iconBefore={
              discovered ? (
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Compass className="w-3.5 h-3.5 shrink-0" />
              )
            }
            onClick={() => void handleDiscoverFields()}
          >
            {discovered ? t('common.refresh') : t('common.discover')}
          </AdsButton>
        </div>
      </div>

      {statusMessage && (
        <AdsSectionMessage appearance={statusMessage.kind === 'error' ? 'error' : 'success'}>
          <div className="flex items-center justify-between gap-2">
            <p className="m-0 text-xs">{statusMessage.text}</p>
            <AdsIconButton
              appearance="subtle"
              spacing="compact"
              label="Dismiss message"
              icon={<X className="w-3 h-3 shrink-0" />}
              onClick={() => setStatusMessage(null)}
            />
          </div>
        </AdsSectionMessage>
      )}

      {localState.assetsLookupForbidden && enabledAssetsFieldCount > 0 && assetLabelCount === 0 && (
        <AdsSectionMessage appearance="information">
          <p className="m-0 text-xs">
            Assets API access denied (403). Ask an admin to run <strong>Sync Assets</strong> and{' '}
            <strong>Export</strong>, then <strong>Import</strong> the JSON file here.
          </p>
        </AdsSectionMessage>
      )}

      {/* Manual add inline form */}
      {showManualAdd && (
        <div className="rounded-[6px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--ds-text,#172b4d)]">
              Add custom field by ID
            </span>
            <AdsIconButton
              appearance="subtle"
              spacing="compact"
              label="Close manual add"
              icon={<X className="w-3.5 h-3.5 shrink-0" />}
              onClick={() => setShowManualAdd(false)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-start">
            <div>
              <AdsTextField
                isCompact
                value={manualId}
                onChange={(e) => setManualId(e.currentTarget.value)}
                placeholder="customfield_10057"
                aria-label="Custom field ID"
              />
              {manualIdError && (
                <p className="m-0 mt-1 text-[11px] text-[var(--ds-text-danger,#ae2e24)]">
                  {manualIdError}
                </p>
              )}
            </div>
            <div>
              <AdsTextField
                isCompact
                value={manualLabel}
                onChange={(e) => setManualLabel(e.currentTarget.value)}
                placeholder="Display label (e.g. Solution Group)"
                aria-label="Custom field display label"
              />
            </div>
            <div>
              <select
                value={manualKind}
                onChange={(e) => setManualKind(e.currentTarget.value as CustomFieldKind)}
                aria-label="Custom field type"
                className="ads-input h-[30px] w-full px-2 text-xs"
              >
                <option value="assets">Assets</option>
                <option value="text">Text</option>
                <option value="select">Select</option>
                <option value="multiselect">Multi-select</option>
                <option value="user">User</option>
                <option value="date">Date</option>
                <option value="number">Number</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="flex justify-end">
              <AdsButton
                appearance="primary"
                spacing="compact"
                isDisabled={!trimmedManualId || Boolean(manualIdError)}
                onClick={() => void handleManualAdd()}
              >
                Add
              </AdsButton>
            </div>
          </div>
        </div>
      )}

      {/* Inspect sample issue helper (great for non-admin or huge Jira sites) */}
      {syncConfig.site && (
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex-1 min-w-[180px]">
            <AdsTextField
              isCompact
              value={sampleIssueKey}
              onChange={(e) => setSampleIssueKey(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleInspectIssue();
                }
              }}
              placeholder="Or inspect a sample issue key (e.g. SUP-123)…"
              aria-label="Sample Jira issue key to inspect custom fields"
              elemBeforeInput={
                <span
                  className="pl-2 inline-flex items-center pointer-events-none"
                  style={{ color: 'var(--ds-icon-subtle)' }}
                >
                  <FileSearch className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </span>
              }
            />
          </div>
          <AdsButton
            appearance="default"
            spacing="compact"
            isLoading={inspectingIssue}
            isDisabled={!sampleIssueKey.trim() || inspectingIssue}
            onClick={() => void handleInspectIssue()}
          >
            Inspect issue
          </AdsButton>
        </div>
      )}

      {/* Discovery results picker */}
      {discovered && (
        <div className="rounded-[6px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--ds-text,#172b4d)]">
              {discoverySource === 'issue'
                ? `Fields on ${sampleIssueKey.trim().toUpperCase()}`
                : 'Discovered Jira custom fields'}{' '}
              ({filteredDiscovered.length})
            </span>
            <div className="flex items-center gap-1.5">
              {assetsDiscoveredCount > 0 && (
                <AdsButton
                  appearance={assetsOnly ? 'primary' : 'subtle'}
                  spacing="compact"
                  aria-pressed={assetsOnly}
                  onClick={() => setAssetsOnly((v) => !v)}
                >
                  Assets only ({assetsDiscoveredCount})
                </AdsButton>
              )}
              <AdsIconButton
                appearance="subtle"
                spacing="compact"
                label="Close discovered fields"
                icon={<X className="w-3.5 h-3.5 shrink-0" />}
                onClick={() => setDiscovered(null)}
              />
            </div>
          </div>

          <AdsTextField
            isCompact
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchQuery) {
                e.preventDefault();
                setSearchQuery('');
              }
            }}
            placeholder="Search by field name or ID…"
            aria-label="Filter discovered custom fields"
            elemBeforeInput={
              <span
                className="pl-2 inline-flex items-center pointer-events-none"
                style={{ color: 'var(--ds-icon-subtle)' }}
              >
                <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </span>
            }
            elemAfterInput={
              searchQuery ? (
                <span className="pr-0.5 inline-flex items-center">
                  <AdsIconButton
                    appearance="subtle"
                    spacing="compact"
                    onClick={() => setSearchQuery('')}
                    label="Clear field search"
                    icon={<X className="w-3 h-3 shrink-0" aria-hidden="true" />}
                  />
                </span>
              ) : undefined
            }
          />

          <div className="max-h-[220px] overflow-y-auto flex flex-col gap-1 pr-0.5">
            {filteredDiscovered.length === 0 ? (
              <p className="m-0 py-3 text-center text-xs text-[var(--ds-text-subtle,#44546f)]">
                No matching custom fields.
              </p>
            ) : (
              filteredDiscovered.slice(0, 80).map((field) => {
                const alreadyAdded = configuredIds.has(field.id);
                return (
                  <div
                    key={field.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] bg-[var(--ds-surface,#ffffff)] border border-[var(--ds-border,#091e4224)]"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-xs font-medium text-[var(--ds-text,#172b4d)] truncate">
                        {field.name}
                      </span>
                      <code className="text-[11px] font-mono text-[var(--ds-text-subtlest,#626f86)] shrink-0">
                        {field.id}
                      </code>
                      <AdsLozenge appearance={KIND_APPEARANCE[field.kind]}>
                        {t(KIND_LABEL_KEYS[field.kind])}
                      </AdsLozenge>
                      {field.hasValue && (
                        <AdsLozenge appearance="success">{t('customFields.hasValue')}</AdsLozenge>
                      )}
                    </div>
                    <AdsButton
                      appearance={alreadyAdded ? 'subtle' : 'default'}
                      spacing="compact"
                      isDisabled={alreadyAdded}
                      onClick={() => void handleAddDiscovered(field)}
                    >
                      {alreadyAdded ? 'Added' : 'Add'}
                    </AdsButton>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Configured custom fields */}
      {customFields.length === 0 ? (
        <div className="rounded-[6px] border border-dashed border-[var(--ds-border,#091e4224)] px-5 py-5 flex flex-wrap items-center justify-between gap-3 text-xs leading-relaxed text-[var(--ds-text-subtle,#44546f)]">
          <span>
            No custom fields added.{' '}
            {syncConfig.site
              ? 'Click Discover, inspect an issue key, or Import a JSON file.'
              : 'Connect a Jira Cloud site or Import a JSON file.'}
          </span>
          {!syncConfig.site && onOpenConnection && (
            <AdsButton appearance="default" spacing="compact" onClick={onOpenConnection}>
              Open connection
            </AdsButton>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {customFields.map((field) => (
            <div
              key={field.id}
              className={`rounded-[6px] border px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
                field.enabled
                  ? 'border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)]'
                  : 'border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] opacity-65'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <input
                  type="checkbox"
                  checked={field.enabled}
                  onChange={() => void handleToggleEnabled(field.id)}
                  aria-label={`Enable ${field.label}`}
                  className="w-3.5 h-3.5 shrink-0 cursor-pointer accent-[var(--ds-background-brand-bold,#0c66e4)]"
                />
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <input
                    type="text"
                    defaultValue={field.label}
                    key={`${field.id}:${field.label}`}
                    onBlur={(e) => {
                      const trimmed = e.currentTarget.value.trim();
                      if (!trimmed) {
                        e.currentTarget.value = field.label;
                        return;
                      }
                      if (trimmed !== field.label) {
                        void handleRenameField(field.id, trimmed);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        e.currentTarget.value = field.label;
                        e.currentTarget.blur();
                      }
                    }}
                    aria-label={`Display label for ${field.id}`}
                    className="bg-transparent border-0 p-0 rounded-[3px] text-xs font-semibold text-[var(--ds-text,#172b4d)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1 focus:underline truncate w-full"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <code className="text-[11px] font-mono text-[var(--ds-text-subtlest,#626f86)]">
                      {field.id}
                    </code>
                    <AdsLozenge appearance={KIND_APPEARANCE[field.kind]}>
                      {t(KIND_LABEL_KEYS[field.kind])}
                    </AdsLozenge>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {confirmRemoveFieldId === field.id ? (
                  <>
                    <AdsButton
                      appearance="subtle"
                      spacing="compact"
                      onClick={() => setConfirmRemoveFieldId(null)}
                    >
                      Cancel
                    </AdsButton>
                    <AdsButton
                      appearance="danger"
                      spacing="compact"
                      onClick={() => {
                        setConfirmRemoveFieldId(null);
                        void handleRemoveField(field.id);
                      }}
                    >
                      Remove
                    </AdsButton>
                  </>
                ) : (
                  <AdsIconButton
                    appearance="subtle"
                    spacing="compact"
                    label={`Remove ${field.label}`}
                    icon={<Trash2 className="w-3.5 h-3.5 text-[var(--ds-icon-subtle,#626f86)]" />}
                    onClick={() => setConfirmRemoveFieldId(field.id)}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Assets label cache footer */}
      <div className="pt-3.5 border-t border-[var(--ds-border,#091e4224)] flex flex-wrap items-center justify-between gap-3 text-xs leading-relaxed text-[var(--ds-text-subtlest,#626f86)]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Database className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            Cached Assets labels:{' '}
            <strong className="text-[var(--ds-text-subtle,#44546f)]">{assetLabelCount}</strong>{' '}
            (included in Export for teammates without Assets access)
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {enabledAssetsFieldCount > 0 && syncConfig.site && (
            <AdsButton
              appearance="default"
              spacing="compact"
              isLoading={syncingAssets}
              isDisabled={syncingAssets}
              iconBefore={<RefreshCw className="w-3 h-3 shrink-0" />}
              onClick={() => void handleSyncAssets()}
              title="Fetch Assets labels for configured Assets fields to Export and share"
            >
              Sync Assets
            </AdsButton>
          )}
          {assetLabelCount > 0 &&
            (confirmClearCache ? (
              <>
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={() => setConfirmClearCache(false)}
                >
                  Cancel
                </AdsButton>
                <AdsButton
                  appearance="danger"
                  spacing="compact"
                  onClick={() => {
                    setConfirmClearCache(false);
                    void handleClearAssetCache();
                  }}
                >
                  Clear cache
                </AdsButton>
              </>
            ) : (
              <AdsButton
                appearance="subtle"
                spacing="compact"
                className="gridline-subtle-trail"
                onClick={() => setConfirmClearCache(true)}
              >
                Clear cache
              </AdsButton>
            ))}
        </div>
      </div>
    </section>
  );
}
