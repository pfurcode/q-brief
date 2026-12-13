import type { MouseEventHandler, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export interface AdsButtonProps {
  appearance?: 'primary' | 'default' | 'subtle' | 'danger';
  spacing?: 'default' | 'compact';
  isSelected?: boolean;
  isDisabled?: boolean;
  isLoading?: boolean;
  iconBefore?: ReactNode;
  iconAfter?: ReactNode;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  type?: 'button' | 'submit' | 'reset';
  title?: string;
  'aria-label'?: string;
  'aria-pressed'?: boolean;
  'aria-expanded'?: boolean;
  'aria-haspopup'?: 'menu' | 'listbox' | 'true' | 'false';
  className?: string;
  children?: ReactNode;
}

export interface AdsIconButtonProps {
  appearance?: 'primary' | 'default' | 'subtle' | 'danger';
  spacing?: 'default' | 'compact';
  isSelected?: boolean;
  isDisabled?: boolean;
  icon: ReactNode;
  label: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  type?: 'button' | 'submit' | 'reset';
  tabIndex?: number;
  className?: string;
}

function getAppearanceClass(
  appearance: 'primary' | 'default' | 'subtle' | 'danger',
  isSelected?: boolean,
): string {
  if (isSelected) {
    return 'ads-btn-selected';
  }
  switch (appearance) {
    case 'primary':
      return 'ads-btn-primary';
    case 'subtle':
      return 'ads-btn-subtle';
    case 'danger':
      return 'ads-btn-danger';
    case 'default':
    default:
      return 'ads-btn-default';
  }
}

export function AdsButton({
  appearance = 'default',
  spacing = 'default',
  isSelected = false,
  isDisabled = false,
  isLoading = false,
  iconBefore,
  iconAfter,
  onClick,
  type = 'button',
  title,
  'aria-label': ariaLabel,
  'aria-pressed': ariaPressed,
  'aria-expanded': ariaExpanded,
  'aria-haspopup': ariaHaspopup,
  className = '',
  children,
}: AdsButtonProps) {
  const spacingClasses =
    spacing === 'compact' ? 'ads-btn-compact h-[26px] text-[12px]' : 'h-8 text-[13px]';
  const appearanceClass = getAppearanceClass(appearance, isSelected);
  const disabled = isDisabled || isLoading;

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      aria-busy={isLoading || undefined}
      className={`ads-btn ${appearanceClass} relative inline-flex items-center justify-center rounded-[6px] font-medium leading-none whitespace-nowrap select-none cursor-pointer ${spacingClasses} ${className}`.trim()}
    >
      <span
        aria-hidden={isLoading || undefined}
        className={`inline-flex items-center justify-center gap-1.5 ${isLoading ? 'opacity-0' : ''}`.trim()}
      >
        {iconBefore && (
          <span className="inline-flex items-center justify-center shrink-0 [&_svg]:block">
            {iconBefore}
          </span>
        )}
        {children !== undefined && children !== null && (
          <span className="inline-flex items-center leading-none">{children}</span>
        )}
        {iconAfter && (
          <span className="inline-flex items-center justify-center shrink-0 [&_svg]:block">
            {iconAfter}
          </span>
        )}
      </span>
      {isLoading && (
        <span className="absolute inset-0 inline-flex items-center justify-center [&_svg]:block">
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        </span>
      )}
    </button>
  );
}

export function AdsIconButton({
  appearance = 'subtle',
  spacing = 'default',
  isSelected = false,
  isDisabled = false,
  icon,
  label,
  onClick,
  type = 'button',
  tabIndex,
  className = '',
}: AdsIconButtonProps) {
  const sizeClasses =
    spacing === 'compact' ? 'ads-btn-icon-sm h-[26px] w-[26px]' : 'ads-btn-icon h-7 w-7';
  const appearanceClass = getAppearanceClass(appearance, isSelected);

  return (
    <button
      type={type}
      tabIndex={tabIndex}
      onClick={onClick}
      disabled={isDisabled}
      title={label}
      aria-label={label}
      aria-pressed={isSelected || undefined}
      className={`ads-btn ${appearanceClass} !p-0 inline-flex items-center justify-center rounded-[6px] shrink-0 select-none cursor-pointer ${sizeClasses} ${className}`.trim()}
    >
      <span className="inline-flex items-center justify-center shrink-0 [&_svg]:block">
        {icon}
      </span>
    </button>
  );
}
