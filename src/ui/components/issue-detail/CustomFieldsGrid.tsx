import type { Dispatch, SetStateAction } from 'react';
import { Check, Copy } from 'lucide-react';
import type { IssueDetail as IssueDetailData, TransitionRequiredField } from '../../../core/api/jira.ts';
import type { CustomFieldConfig } from '../../../core/storage/schema.ts';
import { AdfRenderer } from '../AdfRenderer.tsx';
import { AdsButton, AdsIconButton, AdsTag, AdsTextField } from '../ads/index.ts';
import { Timestamp } from '../Timestamp.tsx';

export interface DisplayedCustomFieldEntry {
  id: string;
  label: string;
  kind: CustomFieldConfig['kind'];
  value: NonNullable<IssueDetailData['customFields']>[number] | null;
}

export interface CustomFieldsGridProps {
  fields: readonly DisplayedCustomFieldEntry[];
  hasDividerAbove: boolean;
  canEdit: boolean;
  editingCustomFieldId: string | null;
  setEditingCustomFieldId: (id: string | null) => void;
  customFieldDraft: string | string[];
  setCustomFieldDraft: Dispatch<SetStateAction<string | string[]>>;
  assetPickerQuery: string;
  setAssetPickerQuery: (q: string) => void;
  savingCustomField: boolean;
  loadingEditMeta: boolean;
  editMetaFields: readonly TransitionRequiredField[] | null;
  assetLabels?: Record<string, string>;
  fieldAssetIds?: Record<string, string[]>;
  copiedFieldId: string | null;
  onStartEdit: (
    fieldId: string,
    kind: CustomFieldConfig['kind'],
    value: DisplayedCustomFieldEntry['value'],
  ) => void;
  onSaveUpdate: (
    fieldId: string,
    kind: CustomFieldConfig['kind'],
    payload: { value?: unknown; assetObjectIds?: string[] },
  ) => void;
  onCopyField: (fieldId: string, label: string, text: string) => void;
}

export function CustomFieldsGrid({
  fields,
  hasDividerAbove,
  canEdit,
  editingCustomFieldId,
  setEditingCustomFieldId,
  customFieldDraft,
  setCustomFieldDraft,
  assetPickerQuery,
  setAssetPickerQuery,
  savingCustomField,
  loadingEditMeta,
  editMetaFields,
  assetLabels,
  fieldAssetIds,
  copiedFieldId,
  onStartEdit,
  onSaveUpdate,
  onCopyField,
}: CustomFieldsGridProps) {
  if (fields.length === 0) {
    return null;
  }

  return (
    <>
      {hasDividerAbove && (
        <div className="col-span-2 border-t" style={{ borderColor: 'var(--ds-border)' }} />
      )}
      {fields.map(({ id, label, kind, value }) => {
        const isEditing = editingCustomFieldId === id;
        const isWideCustomField =
          isEditing ||
          Boolean(value?.adf) ||
          Boolean(value?.items && value.items.length > 2) ||
          Boolean(value?.text && value.text.length > 48);
        const isEditableKind =
          canEdit &&
          (kind === 'assets' ||
            kind === 'text' ||
            kind === 'number' ||
            kind === 'date' ||
            kind === 'select' ||
            kind === 'multiselect');

        const assetOptions =
          isEditing && kind === 'assets'
            ? (() => {
                const labelsMap = assetLabels ?? {};
                const scopedIds = (fieldAssetIds?.[id] ?? []).filter((objId) =>
                  Boolean(labelsMap[objId]),
                );
                const ids = scopedIds.length > 0 ? scopedIds : Object.keys(labelsMap);
                const q = assetPickerQuery.trim().toLowerCase();
                return ids
                  .map((objId) => ({
                    id: objId,
                    label: labelsMap[objId] || `#${objId}`,
                  }))
                  .filter(
                    (opt) =>
                      !q || opt.label.toLowerCase().includes(q) || opt.id.toLowerCase().includes(q),
                  )
                  .sort((a, b) =>
                    a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }),
                  );
              })()
            : [];

        const selectMeta =
          isEditing && (kind === 'select' || kind === 'multiselect')
            ? editMetaFields?.find((f) => f.key === id)
            : undefined;

        return (
          <div
            key={id}
            className={`group/cf flex flex-col gap-0.5 min-w-0 ${
              isWideCustomField ? 'col-span-2' : ''
            }`}
          >
            <dt
              className="text-[12px] font-medium leading-[16px] truncate"
              style={{ color: 'var(--ds-text-subtle)' }}
              title={`${label} (${id})`}
            >
              {label}
            </dt>
            <dd className="flex flex-col gap-1 min-w-0 m-0">
              {isEditing ? (
                <div
                  className="qbrief-popover-inline w-full p-2 rounded-[4px] border flex flex-col gap-1.5"
                  style={{
                    backgroundColor: 'var(--ds-surface-sunken)',
                    borderColor: 'var(--ds-border-focused)',
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && !savingCustomField) {
                      e.stopPropagation();
                      setEditingCustomFieldId(null);
                    }
                  }}
                >
                  {kind === 'assets' ? (
                    <>
                      <AdsTextField
                        isCompact
                        value={assetPickerQuery}
                        onChange={(e) => setAssetPickerQuery(e.currentTarget.value)}
                        placeholder={`Search ${label.toLowerCase()}…`}
                        aria-label={`Search ${label}`}
                        autoFocus
                      />
                      {assetOptions.length === 0 ? (
                        <span
                          className="text-[11px] px-1"
                          style={{ color: 'var(--ds-text-subtlest)' }}
                        >
                          {Object.keys(assetLabels ?? {}).length === 0
                            ? 'No Assets cached yet. Run Sync Assets or Import in Settings.'
                            : 'No matching options.'}
                        </span>
                      ) : (
                        <div className="max-h-[150px] overflow-y-auto flex flex-col gap-0.5">
                          {assetOptions.slice(0, 60).map((opt) => {
                            const isCurrent = value?.assetObjectIds?.includes(opt.id);
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={savingCustomField}
                                onClick={() =>
                                  onSaveUpdate(id, 'assets', { assetObjectIds: [opt.id] })
                                }
                                className={`w-full text-left px-2 py-1 rounded-[3px] text-[12px] border-0 cursor-pointer flex items-center justify-between gap-2 transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-2px] ${
                                  isCurrent
                                    ? 'font-semibold bg-[var(--ds-background-selected)]'
                                    : 'bg-transparent'
                                }`}
                                style={{
                                  color: 'var(--ds-text)',
                                }}
                              >
                                <span className="truncate">{opt.label}</span>
                                {isCurrent && (
                                  <Check
                                    className="w-3 h-3 shrink-0"
                                    style={{ color: 'var(--ds-icon-brand)' }}
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1 pt-1">
                        {value ? (
                          <AdsButton
                            appearance="subtle"
                            spacing="compact"
                            isDisabled={savingCustomField}
                            onClick={() => onSaveUpdate(id, 'assets', { assetObjectIds: [] })}
                          >
                            Clear
                          </AdsButton>
                        ) : (
                          <span />
                        )}
                        <AdsButton
                          appearance="subtle"
                          spacing="compact"
                          isDisabled={savingCustomField}
                          onClick={() => setEditingCustomFieldId(null)}
                        >
                          Cancel
                        </AdsButton>
                      </div>
                    </>
                  ) : kind === 'select' || kind === 'multiselect' ? (
                    <>
                      {loadingEditMeta ? (
                        <span
                          className="text-[11px] px-1"
                          style={{ color: 'var(--ds-text-subtlest)' }}
                        >
                          Loading options…
                        </span>
                      ) : selectMeta?.allowedValues && selectMeta.allowedValues.length > 0 ? (
                        kind === 'select' ? (
                          <select
                            aria-label={label}
                            value={typeof customFieldDraft === 'string' ? customFieldDraft : ''}
                            disabled={savingCustomField}
                            onChange={(e) => setCustomFieldDraft(e.currentTarget.value)}
                            className="ads-input h-[28px] w-full px-2 text-[12px]"
                          >
                            <option value="">None (clear)</option>
                            {selectMeta.allowedValues.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="max-h-[130px] overflow-y-auto flex flex-col gap-1">
                            {selectMeta.allowedValues.map((opt) => {
                              const selected =
                                Array.isArray(customFieldDraft) &&
                                customFieldDraft.includes(opt.id);
                              return (
                                <label
                                  key={opt.id}
                                  className="flex items-center gap-2 text-[12px] cursor-pointer"
                                  style={{ color: 'var(--ds-text)' }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={selected}
                                    disabled={savingCustomField}
                                    onChange={() => {
                                      setCustomFieldDraft((prev) => {
                                        const cur = Array.isArray(prev) ? prev : [];
                                        return cur.includes(opt.id)
                                          ? cur.filter((x) => x !== opt.id)
                                          : [...cur, opt.id];
                                      });
                                    }}
                                    className="w-3.5 h-3.5 accent-[var(--ds-background-brand-bold,#0c66e4)]"
                                  />
                                  <span className="truncate">{opt.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        )
                      ) : (
                        <span
                          className="text-[11px] px-1"
                          style={{ color: 'var(--ds-text-subtlest)' }}
                        >
                          This field is not editable on this issue&apos;s Edit screen.
                        </span>
                      )}
                      <div className="flex items-center justify-end gap-1 pt-1">
                        <AdsButton
                          appearance="subtle"
                          spacing="compact"
                          isDisabled={savingCustomField}
                          onClick={() => setEditingCustomFieldId(null)}
                        >
                          Cancel
                        </AdsButton>
                        {selectMeta?.allowedValues && selectMeta.allowedValues.length > 0 && (
                          <AdsButton
                            appearance="primary"
                            spacing="compact"
                            isLoading={savingCustomField}
                            onClick={() => {
                              const fmt = selectMeta.valueFormat ?? 'id';
                              if (kind === 'select') {
                                const v =
                                  typeof customFieldDraft === 'string' ? customFieldDraft : '';
                                onSaveUpdate(id, 'select', {
                                  value: v ? { [fmt]: v } : null,
                                });
                              } else {
                                const arr = Array.isArray(customFieldDraft)
                                  ? customFieldDraft
                                  : [];
                                onSaveUpdate(id, 'multiselect', {
                                  value: arr.map((v) => ({ [fmt]: v })),
                                });
                              }
                            }}
                          >
                            Save
                          </AdsButton>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <AdsTextField
                        isCompact
                        type={
                          kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text'
                        }
                        value={typeof customFieldDraft === 'string' ? customFieldDraft : ''}
                        onChange={(e) => setCustomFieldDraft(e.currentTarget.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const rawStr =
                              typeof customFieldDraft === 'string' ? customFieldDraft.trim() : '';
                            const parsedVal = !rawStr
                              ? null
                              : kind === 'number'
                                ? Number(rawStr)
                                : rawStr;
                            onSaveUpdate(id, kind, { value: parsedVal });
                          }
                        }}
                        placeholder={`Enter ${label.toLowerCase()}…`}
                        aria-label={`Edit ${label}`}
                        autoFocus
                      />
                      <div className="flex items-center justify-end gap-1 pt-0.5">
                        <AdsButton
                          appearance="subtle"
                          spacing="compact"
                          isDisabled={savingCustomField}
                          onClick={() => setEditingCustomFieldId(null)}
                        >
                          Cancel
                        </AdsButton>
                        <AdsButton
                          appearance="primary"
                          spacing="compact"
                          isLoading={savingCustomField}
                          onClick={() => {
                            const rawStr =
                              typeof customFieldDraft === 'string' ? customFieldDraft.trim() : '';
                            const parsedVal = !rawStr
                              ? null
                              : kind === 'number'
                                ? Number(rawStr)
                                : rawStr;
                            onSaveUpdate(id, kind, { value: parsedVal });
                          }}
                        >
                          Save
                        </AdsButton>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex items-start justify-between gap-1.5 min-w-0">
                  {isEditableKind ? (
                    <button
                      type="button"
                      onClick={() => onStartEdit(id, kind, value)}
                      title={`Click to edit ${label}`}
                      aria-label={`Edit ${label}`}
                      className="min-w-0 flex-1 -mx-1.5 -my-1 px-1.5 py-1 rounded-[3px] text-left border-0 bg-transparent cursor-pointer break-words transition-colors hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-1px]"
                      style={{
                        color: value ? 'var(--ds-text)' : 'var(--ds-text-subtlest)',
                      }}
                    >
                      {!value ? (
                        <span>None</span>
                      ) : value.adf ? (
                        <AdfRenderer value={value.adf} />
                      ) : value.items && value.items.length > 1 ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {value.items.map((item, idx) => (
                            <AdsTag key={`${id}-${idx}`} text={item} />
                          ))}
                        </div>
                      ) : (
                        <span className="whitespace-pre-wrap">{value.text}</span>
                      )}
                    </button>
                  ) : (
                    <div
                      className="min-w-0 flex-1 break-words"
                      style={{
                        color: value ? 'var(--ds-text)' : 'var(--ds-text-subtlest)',
                      }}
                    >
                      {!value ? (
                        <span>None</span>
                      ) : value.adf ? (
                        <AdfRenderer value={value.adf} />
                      ) : value.items && value.items.length > 1 ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {value.items.map((item, idx) => (
                            <AdsTag key={`${id}-${idx}`} text={item} />
                          ))}
                        </div>
                      ) : kind === 'date' ? (
                        <Timestamp
                          value={value.text}
                          defaultDisplay={value.text}
                          fallback={value.text}
                        />
                      ) : (
                        <span className="whitespace-pre-wrap select-text">{value.text}</span>
                      )}
                    </div>
                  )}
                  {value && (
                    <div
                      className={`flex items-center shrink-0 transition-opacity ${
                        copiedFieldId === id
                          ? 'opacity-100'
                          : 'opacity-0 group-hover/cf:opacity-100 group-focus-within/cf:opacity-100'
                      }`}
                    >
                      <AdsIconButton
                        appearance="subtle"
                        spacing="compact"
                        onClick={() => onCopyField(id, label, value.text)}
                        label={copiedFieldId === id ? `Copied ${label}` : `Copy ${label}`}
                        icon={
                          copiedFieldId === id ? (
                            <Check
                              className="w-3 h-3 qbrief-check-pop"
                              style={{ color: 'var(--ds-icon-success)' }}
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy
                              className="w-3 h-3"
                              style={{ color: 'var(--ds-icon-subtle)' }}
                              aria-hidden="true"
                            />
                          )
                        }
                      />
                    </div>
                  )}
                </div>
              )}
            </dd>
          </div>
        );
      })}
    </>
  );
}
