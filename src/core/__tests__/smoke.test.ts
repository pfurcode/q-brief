import { describe, expect, it } from 'vitest';
import { resolveTheme } from '../../ui/theme';

describe('Q Brief smoke tests', () => {
  it('resolves explicit light and dark theme modes', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('resolves auto theme mode from system preference', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
  });
});
