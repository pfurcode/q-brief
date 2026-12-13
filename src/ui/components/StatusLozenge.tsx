import type { IssueSummary } from '../../core/storage/schema.ts';
import { AdsLozenge, type AdsLozengeAppearance } from './ads/index.ts';

export type StatusCategoryKey = IssueSummary['status']['categoryKey'];

export interface StatusLozengeProps {
  name: string;
  categoryKey?: StatusCategoryKey;
  size?: 'default' | 'compact';
  className?: string;
}

function getLozengeAppearance(categoryKey?: StatusCategoryKey): AdsLozengeAppearance {
  switch (categoryKey) {
    case 'done':
      return 'success';
    case 'indeterminate':
      return 'inprogress';
    case 'new':
    case 'undefined':
    default:
      return 'default';
  }
}

export function StatusLozenge({
  name,
  categoryKey,
  size = 'default',
  className = '',
}: StatusLozengeProps) {
  return (
    <span title={name} className={`inline-flex items-center min-w-0 shrink ${className}`.trim()}>
      <AdsLozenge
        appearance={getLozengeAppearance(categoryKey)}
        isBold={false}
        size={size}
        maxWidth="none"
      >
        {name}
      </AdsLozenge>
    </span>
  );
}
