export interface AdsTagProps {
  text: string;
  className?: string;
}

export function AdsTag({ text, className = '' }: AdsTagProps) {
  return (
    <span
      title={text}
      className={`inline-flex items-center h-5 px-1.5 rounded-[3px] text-[12px] font-normal leading-none max-w-[180px] shrink-0 ${className}`.trim()}
      style={{
        backgroundColor: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.06))',
        color: 'var(--ds-text, #172b4d)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ds-border, rgba(9, 30, 66, 0.14)) 70%, transparent)',
      }}
    >
      <span className="truncate leading-[14px]">{text}</span>
    </span>
  );
}
