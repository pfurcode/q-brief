import type { InputHTMLAttributes, ReactNode } from 'react';

export interface AdsTextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  isCompact?: boolean;
  isInvalid?: boolean;
  elemBeforeInput?: ReactNode;
  elemAfterInput?: ReactNode;
  containerClassName?: string;
}

export function AdsTextField({
  isCompact = false,
  isInvalid = false,
  elemBeforeInput,
  elemAfterInput,
  containerClassName = '',
  className = '',
  ...inputProps
}: AdsTextFieldProps) {
  const heightClass = isCompact ? 'h-[28px]' : 'h-[36px]';
  const paddingLeftClass = elemBeforeInput ? 'pl-1.5' : 'pl-2.5';
  const paddingRightClass = elemAfterInput ? 'pr-1' : 'pr-2.5';

  return (
    <div
      aria-disabled={inputProps.disabled || undefined}
      className={`ads-input flex items-center w-full box-border ${heightClass} ${
        isInvalid ? 'ads-input-invalid' : ''
      } ${containerClassName}`.trim()}
    >
      {elemBeforeInput && (
        <span className="inline-flex items-center justify-center shrink-0 [&_svg]:block">
          {elemBeforeInput}
        </span>
      )}
      <input
        {...inputProps}
        className={`flex-1 min-w-0 h-full bg-transparent border-0 outline-none text-[13px] leading-[20px] disabled:cursor-not-allowed ${paddingLeftClass} ${paddingRightClass} ${className}`.trim()}
        style={{ color: 'var(--ds-text, #172b4d)' }}
      />
      {elemAfterInput && (
        <span className="inline-flex items-center justify-center shrink-0 [&_svg]:block">
          {elemAfterInput}
        </span>
      )}
    </div>
  );
}
