import lightThemeCss from '@atlaskit/tokens/dist/esm/artifacts/themes/atlassian-light.js';
import darkThemeCss from '@atlaskit/tokens/dist/esm/artifacts/themes/atlassian-dark.js';
import {
  getSyncConfig,
  subscribeStorage,
  updateSyncConfig,
} from '../core/storage/repo.ts';
import type { ThemeMode } from '../core/storage/schema.ts';

export type { ThemeMode };
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'qbrief_theme';
const STYLE_ELEMENT_ID = 'qbrief-atlassian-tokens';

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'auto';
}

function ensureTokenStylesInjected(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `${lightThemeCss}\n${darkThemeCss}`;
  document.head.appendChild(style);
}

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') {
    return mode;
  }
  return prefersDark ? 'dark' : 'light';
}

export function applyTheme(mode: ThemeMode): ResolvedTheme {
  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const resolved = resolveTheme(mode, prefersDark);

  if (typeof document !== 'undefined') {
    ensureTokenStylesInjected();
    const root = document.documentElement;
    root.setAttribute('data-color-mode', resolved);
    root.setAttribute('data-theme', 'light:light dark:dark');
    root.style.colorScheme = resolved;
  }

  return resolved;
}

export async function loadTheme(): Promise<ThemeMode> {
  if (typeof chrome === 'undefined' || !chrome.storage?.sync) {
    return 'auto';
  }
  try {
    const syncConfig = await getSyncConfig();
    if (isThemeMode(syncConfig.ui.theme)) {
      return syncConfig.ui.theme;
    }
  } catch (err) {
    console.error('Failed to load theme preference:', err);
  }
  return 'auto';
}

export async function saveTheme(mode: ThemeMode): Promise<void> {
  applyTheme(mode);
  if (typeof chrome === 'undefined' || !chrome.storage?.sync) {
    return;
  }
  try {
    await updateSyncConfig((prev) => ({
      ...prev,
      ui: {
        ...prev.ui,
        theme: mode,
      },
    }));
  } catch (err) {
    console.error('Failed to save theme preference:', err);
  }
}

export async function initTheme(): Promise<() => void> {
  let currentMode = await loadTheme();
  applyTheme(currentMode);

  const mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  const handleMediaChange = () => {
    if (currentMode === 'auto') {
      applyTheme('auto');
    }
  };

  mediaQuery?.addEventListener('change', handleMediaChange);

  let unsubscribeStorage: (() => void) | null = null;
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    unsubscribeStorage = subscribeStorage((nextSync) => {
      const nextTheme = nextSync.ui.theme;
      if (isThemeMode(nextTheme) && nextTheme !== currentMode) {
        currentMode = nextTheme;
        applyTheme(currentMode);
      }
    });
  }

  return () => {
    mediaQuery?.removeEventListener('change', handleMediaChange);
    unsubscribeStorage?.();
  };
}
