export function Kbd({ children }: { children: string }) {
  return (
    <kbd
      className="inline-flex items-center justify-center min-w-[22px] h-[20px] px-1.5 rounded-[4px] text-[11px] font-semibold leading-none select-none"
      style={{
        fontFamily: 'var(--font-mono)',
        backgroundColor: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.06))',
        color: 'var(--ds-text, #172b4d)',
        border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
        boxShadow: '0 1px 0 var(--ds-border, rgba(9, 30, 66, 0.14))',
      }}
    >
      {children}
    </kbd>
  );
}

export function SectionHeading({ children }: { children: string }) {
  return (
    <h3
      className="text-[12px] font-semibold uppercase tracking-[0.04em] m-0"
      style={{ color: 'var(--ds-text-subtlest, #626f86)' }}
    >
      {children}
    </h3>
  );
}
