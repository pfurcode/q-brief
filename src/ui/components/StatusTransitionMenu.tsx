import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Loader2 } from 'lucide-react';
import { useI18n } from '../../core/i18n/index.tsx';
import type { IssueTransition } from '../../core/api/jira.ts';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import type { IssueSummary } from '../../core/storage/schema.ts';
import { AdsLozenge, type AdsLozengeAppearance } from './ads/index.ts';

export interface StatusTransitionMenuProps {
  issueKey: string;
  currentStatus: IssueSummary['status'];
  onTransitioned: (newStatus: IssueTransition['to']) => void;
  onRequiresInput?: (transition: IssueTransition) => void;
  onError: (message: string, isValidationError: boolean, transition?: IssueTransition) => void;
}

function getSolidStatusButtonStyle(
  categoryKey?: IssueSummary['status']['categoryKey'],
): CSSProperties {
  switch (categoryKey) {
    case 'indeterminate':
      return {
        backgroundColor: 'var(--ds-background-brand-bold, #0C66E4)',
        color: 'var(--ds-text-inverse, #FFFFFF)',
      };
    case 'done':
      return {
        backgroundColor: 'var(--ds-background-success-bold, #216E4E)',
        color: 'var(--ds-text-inverse, #FFFFFF)',
      };
    case 'new':
    case 'undefined':
    default:
      return {
        backgroundColor: 'var(--ds-background-neutral)',
        color: 'var(--ds-text)',
      };
  }
}

function getStatusLozengeAppearance(
  categoryKey?: IssueSummary['status']['categoryKey'],
): AdsLozengeAppearance {
  switch (categoryKey) {
    case 'indeterminate':
      return 'inprogress';
    case 'done':
      return 'success';
    case 'new':
    case 'undefined':
    default:
      return 'default';
  }
}

export function StatusTransitionMenu({
  issueKey,
  currentStatus,
  onTransitioned,
  onRequiresInput,
  onError,
}: StatusTransitionMenuProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [loadingTransitions, setLoadingTransitions] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [justTransitioned, setJustTransitioned] = useState(false);
  const [transitions, setTransitions] = useState<IssueTransition[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const popTimerRef = useRef<number | null>(null);
  const fetchSeqRef = useRef(0);
  const activeIssueKeyRef = useRef(issueKey);
  const mountedRef = useRef(true);
  const transitionsLoadedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
    };
  }, []);

  // Reset menu state when switching issues or when status changes
  useEffect(() => {
    activeIssueKeyRef.current = issueKey;
    fetchSeqRef.current += 1;
    transitionsLoadedRef.current = false;
    setOpen(false);
    setLoadingTransitions(false);
    setTransitioning(false);
    setJustTransitioned(false);
    setTransitions([]);
    setLoadError(null);
  }, [issueKey, currentStatus.id]);

  // Close on outside click or Escape + Arrow/Home/End keyboard navigation
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        return;
      }

      const menu = menuRef.current;
      if (!menu) return;
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
      if (items.length === 0) return;

      event.preventDefault();
      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      let nextIdx = 0;

      if (event.key === 'Home') {
        nextIdx = 0;
      } else if (event.key === 'End') {
        nextIdx = items.length - 1;
      } else if (event.key === 'ArrowDown') {
        nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
      } else if (event.key === 'ArrowUp') {
        nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
      }

      items[nextIdx]?.focus();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const loadTransitions = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoadingTransitions(true);
    setLoadError(null);

    const response = await sendRuntimeMessage<IssueTransition[]>({
      type: 'GET_TRANSITIONS',
      issueKey,
    });

    if (!mountedRef.current || seq !== fetchSeqRef.current) {
      return;
    }

    if (response.ok && Array.isArray(response.data)) {
      transitionsLoadedRef.current = true;
      setTransitions(response.data);
      setLoadError(null);
    } else {
      transitionsLoadedRef.current = false;
      setTransitions([]);
      setLoadError(
        response.ok
          ? 'Unable to load available transitions.'
          : response.error.message || 'Unable to load available transitions.',
      );
    }
    setLoadingTransitions(false);
  }, [issueKey]);

  const handleToggle = () => {
    if (transitioning) return;
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (!transitionsLoadedRef.current) {
      void loadTransitions();
    }
  };

  const handleSelectTransition = async (transition: IssueTransition) => {
    if (transitioning) return;
    setOpen(false);

    if (transition.requiredFields && transition.requiredFields.length > 0 && onRequiresInput) {
      onRequiresInput(transition);
      return;
    }

    const targetIssueKey = issueKey;
    setTransitioning(true);

    const response = await sendRuntimeMessage<{
      transitioned: boolean;
      status?: IssueTransition['to'];
    }>({
      type: 'TRANSITION_ISSUE',
      issueKey: targetIssueKey,
      transitionId: transition.id,
    });

    if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
      return;
    }

    setTransitioning(false);

    if (response.ok) {
      setJustTransitioned(true);
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
      popTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setJustTransitioned(false);
      }, 380);
      onTransitioned(response.data?.status ?? transition.to);
    } else {
      const isValidation = response.error.code === 'VALIDATION_ERROR';
      const fallbackMessage = isValidation
        ? 'This transition requires additional fields on a transition screen in Jira.'
        : 'Unable to transition issue.';
      onError(response.error.message || fallbackMessage, isValidation, transition);
    }
  };

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        disabled={transitioning}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('detail.statusButtonAria', { status: currentStatus.name })}
        className={`h-[32px] px-3 rounded-[6px] border-0 inline-flex items-center gap-1.5 text-[13px] font-semibold leading-none whitespace-nowrap cursor-pointer select-none shadow-[0_1px_2px_rgba(9,30,66,0.14)] transition-[background-color,color,opacity,transform,box-shadow] duration-200 hover:opacity-92 active:scale-[0.98] disabled:opacity-70 disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-2 ${
          justTransitioned ? 'qbrief-status-pop' : ''
        }`}
        style={getSolidStatusButtonStyle(currentStatus.categoryKey)}
      >
        <span className="inline-flex items-center leading-none">{currentStatus.name}</span>
        {transitioning ? (
          <Loader2
            className="w-3.5 h-3.5 block shrink-0 animate-spin opacity-90"
            strokeWidth={2}
            aria-hidden="true"
          />
        ) : (
          <ChevronDown
            className={`w-3.5 h-3.5 block shrink-0 opacity-90 transition-transform ${open ? 'rotate-180' : ''}`}
            strokeWidth={2}
            aria-hidden="true"
          />
        )}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={t('detail.availableTransitions')}
          className="qbrief-popover absolute left-0 top-full mt-1.5 min-w-[210px] max-w-[min(280px,calc(100vw-32px))] rounded-[8px] border py-1 z-30"
          style={{
            backgroundColor: 'var(--ds-surface-overlay, var(--ds-surface, #ffffff))',
            borderColor: 'var(--ds-border)',
            boxShadow:
              'var(--ds-shadow-overlay, 0 4px 8px -2px rgba(9, 30, 66, 0.25), 0 0 1px rgba(9, 30, 66, 0.31))',
          }}
        >
          {loadingTransitions ? (
            <div
              className="px-3 py-2 flex items-center gap-2 text-[12px]"
              style={{ color: 'var(--ds-text-subtle)' }}
            >
              <Loader2 className="w-3.5 h-3.5 block animate-spin shrink-0" aria-hidden="true" />
              <span>Loading transitions…</span>
            </div>
          ) : loadError ? (
            <div className="px-3 py-2 text-[12px]" style={{ color: 'var(--ds-text-danger)' }}>
              {loadError}
            </div>
          ) : transitions.length === 0 ? (
            <div className="px-3 py-2 text-[12px]" style={{ color: 'var(--ds-text-subtlest)' }}>
              No transitions available.
            </div>
          ) : (
            transitions.map((transition) => {
              const showTransitionName =
                transition.name.trim().toLowerCase() !==
                transition.to.name.trim().toLowerCase();
              const reqFields = transition.requiredFields ?? [];
              const hasUnsupported = reqFields.some((f) => f.kind === 'unsupported');
              const hasRequired = reqFields.length > 0;

              const itemTitle = hasUnsupported
                ? 'Requires fields in Jira'
                : hasRequired
                  ? 'Requires additional fields'
                  : undefined;

              return (
                <button
                  key={transition.id}
                  type="button"
                  role="menuitem"
                  title={itemTitle}
                  onClick={() => void handleSelectTransition(transition)}
                  className="w-full px-3 py-1.5 border-0 bg-transparent text-left flex items-center justify-between gap-2 cursor-pointer transition-colors hover:bg-[var(--ds-background-neutral-subtle-hovered,rgba(9,30,66,0.06))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ds-border-focused,#388bff)] focus-visible:bg-[var(--ds-background-neutral-subtle-hovered,rgba(9,30,66,0.06))]"
                >
                  <div className="flex flex-col items-start gap-0.5 min-w-0">
                    <AdsLozenge
                      appearance={getStatusLozengeAppearance(transition.to.categoryKey)}
                      isBold={false}
                    >
                      {transition.to.name}
                    </AdsLozenge>
                    {showTransitionName && (
                      <span
                        className="text-[11px] truncate max-w-full"
                        style={{ color: 'var(--ds-text-subtlest)' }}
                      >
                        {transition.name}
                      </span>
                    )}
                  </div>

                  {hasUnsupported ? (
                    <>
                      <ExternalLink
                        className="w-3 h-3 shrink-0"
                        style={{ color: 'var(--ds-icon-subtle)' }}
                        aria-hidden="true"
                      />
                      <span className="sr-only"> (requires Jira)</span>
                    </>
                  ) : hasRequired ? (
                    <>
                      <ChevronRight
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--ds-icon-subtle)' }}
                        aria-hidden="true"
                      />
                      <span className="sr-only"> (requires additional fields)</span>
                    </>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
