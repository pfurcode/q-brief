import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { sanitizeUrl } from '../../../core/adf/sanitize.ts';

export interface AdsSectionMessageAction {
  key: string;
  label: string;
  onClick?: () => void;
  href?: string;
  target?: string;
  disabled?: boolean;
}

export type AdsSectionMessageAppearance = 'information' | 'warning' | 'error' | 'success';

export interface AdsSectionMessageProps {
  appearance?: AdsSectionMessageAppearance;
  title?: string;
  actions?: AdsSectionMessageAction[];
  children: ReactNode;
  className?: string;
}

function getAppearanceConfig(appearance: AdsSectionMessageAppearance) {
  switch (appearance) {
    case 'warning':
      return {
        backgroundColor: 'var(--ds-background-warning, #fff7d6)',
        borderColor: 'var(--ds-border-warning, #cf9f02)',
        iconColor: 'var(--ds-icon-warning, #cf9f02)',
        Icon: AlertTriangle,
      };
    case 'error':
      return {
        backgroundColor: 'var(--ds-background-danger, #ffeceb)',
        borderColor: 'var(--ds-border-danger, #e2483d)',
        iconColor: 'var(--ds-icon-danger, #c9372c)',
        Icon: AlertCircle,
      };
    case 'success':
      return {
        backgroundColor: 'var(--ds-background-success, #dcfff1)',
        borderColor: 'var(--ds-border-success, #22a06b)',
        iconColor: 'var(--ds-icon-success, #1f845a)',
        Icon: CheckCircle2,
      };
    case 'information':
    default:
      return {
        backgroundColor: 'var(--ds-background-information, #e9f2ff)',
        borderColor: 'var(--ds-border-information, #1d7afc)',
        iconColor: 'var(--ds-icon-information, #0c66e4)',
        Icon: Info,
      };
  }
}

export function AdsSectionMessage({
  appearance = 'information',
  title,
  actions,
  children,
  className = '',
}: AdsSectionMessageProps) {
  const { backgroundColor, borderColor, iconColor, Icon } = getAppearanceConfig(appearance);

  return (
    <div
      role={appearance === 'error' ? 'alert' : 'status'}
      className={`rounded-[3px] p-3 flex items-start gap-2.5 border ${className}`.trim()}
      style={{
        backgroundColor,
        borderColor: `color-mix(in srgb, ${borderColor} 32%, transparent)`,
        color: 'var(--ds-text, #172b4d)',
      }}
    >
      <span
        className="inline-flex items-center justify-center mt-[1px] shrink-0 [&_svg]:block"
        style={{ color: iconColor }}
        aria-hidden="true"
      >
        <Icon className="w-4 h-4" />
      </span>

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        {title && (
          <div
            className="text-[13px] font-semibold leading-[18px] m-0"
            style={{ color: 'var(--ds-text, #172b4d)' }}
          >
            {title}
          </div>
        )}

        <div className="text-[13px] leading-[18px]">{children}</div>

        {actions && actions.length > 0 && (
          <div className="flex items-center flex-wrap gap-1.5 pt-0.5 text-[12px] leading-[16px]">
            {actions.map((action, index) => {
              const safeHref = action.href ? sanitizeUrl(action.href) : null;
              return (
                <span key={action.key} className="inline-flex items-center gap-1.5">
                  {index > 0 && (
                    <span
                      aria-hidden="true"
                      style={{ color: 'var(--ds-text-subtlest, #626f86)' }}
                    >
                      ·
                    </span>
                  )}
                  {safeHref ? (
                    <a
                      href={safeHref}
                      target={action.target}
                      rel={action.target === '_blank' ? 'noopener noreferrer' : undefined}
                      onClick={(event) => {
                        if (action.onClick) {
                          event.preventDefault();
                          action.onClick();
                        }
                      }}
                      className="font-medium no-underline hover:underline cursor-pointer rounded-[2px] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-2"
                      style={{ color: 'var(--ds-link, #0c66e4)' }}
                    >
                      {action.label}
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={action.disabled}
                      onClick={action.onClick}
                      className="p-0 border-0 bg-transparent font-medium hover:underline cursor-pointer rounded-[2px] disabled:opacity-55 disabled:cursor-not-allowed disabled:no-underline focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-2"
                      style={{ color: 'var(--ds-link, #0c66e4)' }}
                    >
                      {action.label}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
