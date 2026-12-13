import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { BookOpen, Settings, X } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import { AdsButton, AdsIconButton, AdsLozenge } from './ads/index.ts';
import { CATEGORIES, type HelpCategoryId } from './help/data.ts';
import {
  AuthPermissionsPanel,
  FieldsAssetsPanel,
  QueuesJqlPanel,
  QuickStartPanel,
  ShortcutsTipsPanel,
  TroubleshootingPanel,
} from './help/panels.tsx';

export interface HelpModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings?: () => void;
}

export interface HelpSectionProps {
  id?: string;
}

export function HelpSection({ id }: HelpSectionProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<HelpCategoryId>('quick-start');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const idPrefix = useId();
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyJql = useCallback(async (exampleId: string, query: string) => {
    try {
      await navigator.clipboard.writeText(query);
      setCopiedId(exampleId);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopiedId((prev) => (prev === exampleId ? null : prev));
        copyTimeoutRef.current = null;
      }, 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }, []);

  return (
    <section
      id={id}
      aria-labelledby={`${idPrefix}-title`}
      className="scroll-mt-20 rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] overflow-hidden"
    >
      <div className="px-[var(--options-card-inset)] py-4.5 border-b border-[var(--ds-border,#091e4224)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--ds-background-information, #e9f2ff)',
              color: 'var(--ds-icon-information, #0c66e4)',
            }}
            aria-hidden="true"
          >
            <BookOpen className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2
              id={`${idPrefix}-title`}
              className="text-[15px] font-semibold leading-[20px] m-0 text-[var(--ds-text,#172b4d)]"
            >
              {t('options.spoke.helpTitle')}
            </h2>
          </div>
        </div>
        <AdsLozenge appearance="default">{CATEGORIES.length} topics</AdsLozenge>
      </div>

      {/* Single-row horizontal topic tabs (avoids nested sidebars inside Settings) */}
      <div
        role="tablist"
        aria-label={t('help.topicsAria')}
        onKeyDown={(event) => {
          const currentIdx = CATEGORIES.findIndex((c) => c.id === activeTab);
          if (currentIdx < 0) return;
          let nextIdx: number | null = null;
          if (event.key === 'ArrowRight') {
            nextIdx = (currentIdx + 1) % CATEGORIES.length;
          } else if (event.key === 'ArrowLeft') {
            nextIdx = (currentIdx - 1 + CATEGORIES.length) % CATEGORIES.length;
          } else if (event.key === 'Home') {
            nextIdx = 0;
          } else if (event.key === 'End') {
            nextIdx = CATEGORIES.length - 1;
          }
          if (nextIdx === null) return;
          event.preventDefault();
          const next = CATEGORIES[nextIdx];
          setActiveTab(next.id);
          const tabEl = document.getElementById(`${idPrefix}-tab-${next.id}`);
          tabEl?.focus();
          tabEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }}
        className="qbrief-help-tablist px-[calc(var(--options-card-inset)-10px)] border-b border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)]"
      >
        {CATEGORIES.map(({ id: catId, labelKey, Icon }) => {
          const isSelected = activeTab === catId;
          return (
            <button
              key={catId}
              role="tab"
              id={`${idPrefix}-tab-${catId}`}
              type="button"
              tabIndex={isSelected ? 0 : -1}
              aria-selected={isSelected}
              aria-controls={`${idPrefix}-panel-${catId}`}
              onClick={(event) => {
                setActiveTab(catId);
                event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
              className="qbrief-help-tab"
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t(labelKey)}</span>
            </button>
          );
        })}
      </div>

      {/* Spacious Content Pane */}
      <div
        role="tabpanel"
        id={`${idPrefix}-panel-${activeTab}`}
        aria-labelledby={`${idPrefix}-tab-${activeTab}`}
        className="px-[var(--options-card-inset)] py-5 min-w-0"
      >
        {activeTab === 'quick-start' && <QuickStartPanel />}
        {activeTab === 'auth' && <AuthPermissionsPanel />}
        {activeTab === 'queues-jql' && (
          <QueuesJqlPanel copiedId={copiedId} onCopy={handleCopyJql} />
        )}
        {activeTab === 'shortcuts' && <ShortcutsTipsPanel />}
        {activeTab === 'fields-assets' && <FieldsAssetsPanel />}
        {activeTab === 'troubleshooting' && <TroubleshootingPanel />}
      </div>
    </section>
  );
}

export function HelpModal({ open, onClose, onOpenSettings }: HelpModalProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<HelpCategoryId>('quick-start');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleSelectTab = useCallback((tabId: HelpCategoryId) => {
    setActiveTab(tabId);
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, []);

  const handleCopyJql = useCallback(async (id: string, query: string) => {
    try {
      await navigator.clipboard.writeText(query);
      setCopiedId(id);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
        copyTimeoutRef.current = null;
      }, 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }, []);

  if (!open) {
    return null;
  }

  return (
    <div
      className="qbrief-backdrop fixed inset-0 z-50 flex items-center justify-center p-3"
      style={{
        backgroundColor: 'var(--ds-blanket, rgba(9, 30, 66, 0.54))',
        backdropFilter: 'blur(2px)',
        WebkitBackdropFilter: 'blur(2px)',
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="qbrief-modal max-w-[680px] max-h-[85vh] w-[calc(100%-24px)] flex flex-col rounded-[8px] overflow-hidden focus:outline-none"
        style={{
          backgroundColor: 'var(--ds-surface-overlay, #ffffff)',
          color: 'var(--ds-text, #172b4d)',
          border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
          boxShadow:
            'var(--ds-shadow-overlay, 0 8px 16px -4px rgba(9, 30, 66, 0.25), 0 0 1px rgba(9, 30, 66, 0.31))',
        }}
      >
        {/* Sticky Header */}
        <header
          className="shrink-0 flex items-center justify-between gap-3 px-4 py-3"
          style={{
            backgroundColor: 'var(--ds-surface-overlay, #ffffff)',
            borderBottom: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--ds-background-information, #e9f2ff)',
                color: 'var(--ds-icon-information, #0c66e4)',
              }}
              aria-hidden="true"
            >
              <BookOpen className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-[15px] font-semibold leading-[20px] m-0 truncate"
                style={{ color: 'var(--ds-text, #172b4d)' }}
              >
                {t('options.spoke.helpTitle')}
              </h2>
            </div>
          </div>

          <AdsIconButton
            appearance="subtle"
            spacing="compact"
            className="gridline-icon-trail"
            icon={<X className="w-4 h-4" />}
            label={t('help.close')}
            onClick={onClose}
          />
        </header>

        {/* Category Tabs */}
        <div
          role="tablist"
          aria-label={t('help.topicsAria')}
          onKeyDown={(event) => {
            const currentIdx = CATEGORIES.findIndex((c) => c.id === activeTab);
            if (currentIdx < 0) return;
            let nextIdx: number | null = null;
            if (event.key === 'ArrowRight') nextIdx = (currentIdx + 1) % CATEGORIES.length;
            else if (event.key === 'ArrowLeft')
              nextIdx = (currentIdx - 1 + CATEGORIES.length) % CATEGORIES.length;
            else if (event.key === 'Home') nextIdx = 0;
            else if (event.key === 'End') nextIdx = CATEGORIES.length - 1;
            if (nextIdx === null) return;
            event.preventDefault();
            const next = CATEGORIES[nextIdx];
            handleSelectTab(next.id);
            const nextBtn = document.getElementById(`help-tab-${next.id}`);
            nextBtn?.focus();
          }}
          className="shrink-0 flex flex-wrap items-center gap-1.5 px-4 py-2"
          style={{
            backgroundColor: 'var(--ds-surface-sunken, #f7f8f9)',
            borderBottom: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
          }}
        >
          {CATEGORIES.map(({ id, labelKey, Icon }) => {
            const isSelected = activeTab === id;
            return (
              <button
                key={id}
                role="tab"
                id={`help-tab-${id}`}
                type="button"
                tabIndex={isSelected ? 0 : -1}
                aria-selected={isSelected}
                aria-controls={`help-panel-${id}`}
                onClick={() => handleSelectTab(id)}
                className={`inline-flex items-center gap-1.5 h-[28px] px-2.5 rounded-[6px] text-[12px] font-medium leading-none cursor-pointer select-none transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1 ${
                  isSelected
                    ? ''
                    : 'hover:bg-[var(--ds-background-neutral-subtle-hovered,rgba(9,30,66,0.06))]'
                }`.trim()}
                style={
                  isSelected
                    ? {
                        backgroundColor: 'var(--ds-background-selected, #e9f2ff)',
                        color: 'var(--ds-text-selected, #0c66e4)',
                        boxShadow:
                          'inset 0 0 0 1px color-mix(in srgb, var(--ds-border-selected, #0c66e4) 40%, transparent)',
                      }
                    : {
                        color: 'var(--ds-text-subtle, #44546f)',
                      }
                }
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t(labelKey)}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div
          ref={bodyRef}
          role="tabpanel"
          id={`help-panel-${activeTab}`}
          aria-labelledby={`help-tab-${activeTab}`}
          className="qbrief-scroll-shadows flex-1 min-h-0 overflow-y-auto px-4 py-3.5"
        >
          <div key={activeTab} className="qbrief-tab-enter">
            {activeTab === 'quick-start' && <QuickStartPanel />}
            {activeTab === 'auth' && <AuthPermissionsPanel />}
            {activeTab === 'queues-jql' && (
              <QueuesJqlPanel copiedId={copiedId} onCopy={handleCopyJql} />
            )}
            {activeTab === 'shortcuts' && <ShortcutsTipsPanel />}
            {activeTab === 'fields-assets' && <FieldsAssetsPanel />}
            {activeTab === 'troubleshooting' && <TroubleshootingPanel />}
          </div>
        </div>

        {/* Sticky Footer */}
        <footer
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
          style={{
            backgroundColor: 'var(--ds-surface-sunken, #f7f8f9)',
            borderTop: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
          }}
        >
          <p
            className="text-[11px] leading-[15px] m-0 flex-1 min-w-[200px]"
            style={{ color: 'var(--ds-text-subtlest, #626f86)' }}
          >
            Q Brief is an independent third-party extension and is not affiliated with, endorsed by,
            or sponsored by Atlassian.
          </p>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenSettings && (
              <AdsButton
                appearance="default"
                spacing="compact"
                iconBefore={<Settings className="w-3.5 h-3.5" />}
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
              >
                {t('common.openSettings')}
              </AdsButton>
            )}
            <AdsButton appearance="primary" spacing="compact" onClick={onClose}>
              Done
            </AdsButton>
          </div>
        </footer>
      </div>
    </div>
  );
}
