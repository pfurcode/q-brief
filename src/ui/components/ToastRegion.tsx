import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone?: ToastTone;
}

export interface ToastRegionProps {
  toast: ToastItem | null;
  suppressed?: boolean;
  durationMs?: number;
  onDismiss: () => void;
}

type AriaNotifyDocument = Document & {
  ariaNotify?: (message: string, options?: { priority?: 'normal' | 'high' }) => void;
};

export function ToastRegion({
  toast,
  suppressed = false,
  durationMs = 2000,
  onDismiss,
}: ToastRegionProps) {
  const [paused, setPaused] = useState(false);
  const lastAnnouncedIdRef = useRef<number | null>(null);

  const visibleToast = suppressed ? null : toast;

  // Announce toast via native ariaNotify when supported (polite live region remains as fallback)
  useEffect(() => {
    if (!visibleToast || lastAnnouncedIdRef.current === visibleToast.id) return;
    lastAnnouncedIdRef.current = visibleToast.id;
    const doc = document as AriaNotifyDocument;
    if (typeof doc.ariaNotify === 'function') {
      try {
        doc.ariaNotify(visibleToast.message, {
          priority: visibleToast.tone === 'error' ? 'high' : 'normal',
        });
      } catch {
        // Fallback live region handles announcement
      }
    }
  }, [visibleToast]);

  // Auto-dismiss unless hovered or keyboard-focused inside the toast
  useEffect(() => {
    if (!visibleToast || paused) return;
    const effectiveDuration =
      visibleToast.tone === 'error' ? Math.max(durationMs, 4000) : durationMs;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, effectiveDuration);
    return () => {
      window.clearTimeout(timer);
    };
  }, [visibleToast, paused, durationMs, onDismiss]);

  const tone = visibleToast?.tone ?? 'success';

  return (
    <>
      {/* Pre-mounted live region fallback for assistive technologies */}
      <div
        className="sr-only"
        aria-live={tone === 'error' ? 'assertive' : 'polite'}
        aria-atomic="true"
      >
        {visibleToast ? visibleToast.message : ''}
      </div>

      <div
        role="region"
        aria-label="Notifications"
        className="fixed right-3 bottom-3 z-40 pointer-events-none flex flex-col items-end gap-1.5 max-w-[calc(100vw-24px)]"
      >
        {visibleToast && (
          <div
            key={visibleToast.id}
            role={tone === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setPaused(false);
              }
            }}
            className="qbrief-toast pointer-events-auto inline-flex items-center gap-2 min-h-[30px] pl-2.5 pr-1.5 py-1 rounded-[7px] border text-[12px] font-medium leading-[16px]"
            style={{
              backgroundColor: 'var(--ds-surface-overlay, var(--ds-surface, #ffffff))',
              borderColor:
                tone === 'error'
                  ? 'var(--ds-border-danger, #f87168)'
                  : 'var(--ds-border-bold, var(--ds-border))',
              color: 'var(--ds-text)',
              boxShadow:
                'var(--ds-shadow-overlay, 0 6px 14px -4px rgba(9, 30, 66, 0.24), 0 0 1px rgba(9, 30, 66, 0.28))',
            }}
          >
            <span
              className="w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor:
                  tone === 'success'
                    ? 'var(--ds-background-success, #dcfff1)'
                    : tone === 'error'
                      ? 'var(--ds-background-danger, #ffeceb)'
                      : 'var(--ds-background-information, #e9f2ff)',
                color:
                  tone === 'success'
                    ? 'var(--ds-icon-success, #1f845a)'
                    : tone === 'error'
                      ? 'var(--ds-icon-danger, #c9372c)'
                      : 'var(--ds-icon-information, #0c66e4)',
              }}
              aria-hidden="true"
            >
              {tone === 'success' ? (
                <Check className="w-2.5 h-2.5 qbrief-check-pop" strokeWidth={2.6} />
              ) : tone === 'error' ? (
                <AlertCircle className="w-2.5 h-2.5" strokeWidth={2.2} />
              ) : (
                <Info className="w-2.5 h-2.5" strokeWidth={2.2} />
              )}
            </span>

            <span className="truncate max-w-[300px]">{visibleToast.message}</span>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="w-5 h-5 rounded-[4px] border-0 bg-transparent inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--ds-background-neutral-subtle-hovered,rgba(9,30,66,0.06))] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1 shrink-0"
              style={{ color: 'var(--ds-icon-subtle)' }}
            >
              <X className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </>
  );
}
