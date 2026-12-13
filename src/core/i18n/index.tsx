import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { LocaleSetting, SupportedLocale } from '../storage/schema.ts';
import {
  EN_MESSAGES,
  SUPPORTED_LOCALES,
  getLoadedMessages,
  loadLocaleMessages,
  type MessageDict,
  type MessageKey,
} from './loader.ts';

export const LANGUAGE_OPTIONS: { value: LocaleSetting; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt_BR', label: 'Português (Brasil)' },
  { value: 'pl', label: 'Polski' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'zh_CN', label: '简体中文' },
];

export function detectBrowserLocale(): SupportedLocale {
  let raw = 'en';
  if (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage) {
    raw = chrome.i18n.getUILanguage();
  } else if (typeof navigator !== 'undefined' && navigator.language) {
    raw = navigator.language;
  }

  const normalized = raw.replace(/-/g, '_').toLowerCase();
  if (normalized.startsWith('de')) return 'de';
  if (normalized.startsWith('fr')) return 'fr';
  if (normalized.startsWith('es')) return 'es';
  if (normalized.startsWith('it')) return 'it';
  if (normalized.startsWith('ja')) return 'ja';
  if (normalized.startsWith('ko')) return 'ko';
  if (normalized.startsWith('zh')) return 'zh_CN';
  if (normalized.startsWith('pt')) return 'pt_BR';
  if (normalized.startsWith('pl')) return 'pl';
  return 'en';
}

export function resolveLocale(setting: LocaleSetting | undefined): SupportedLocale {
  if (!setting || setting === 'auto') {
    return detectBrowserLocale();
  }
  if (SUPPORTED_LOCALES.has(setting)) {
    return setting;
  }
  return 'en';
}

function formatMessage(
  dict: MessageDict,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  let text = dict[key] ?? EN_MESSAGES[key] ?? key;
  if (vars) {
    for (const [varName, value] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{\\{${varName}\\}\\}`, 'g'), String(value));
    }
  }
  return text;
}

export function translate(
  locale: SupportedLocale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  return formatMessage(getLoadedMessages(locale), key, vars);
}

export interface I18nContextValue {
  locale: SupportedLocale;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  t: (key, vars) => translate('en', key, vars),
});

export function I18nProvider({
  setting,
  children,
}: {
  setting: LocaleSetting | undefined;
  children: ReactNode;
}) {
  const locale = resolveLocale(setting);
  const [dict, setDict] = useState<MessageDict>(() => getLoadedMessages(locale));

  useEffect(() => {
    let active = true;
    const immediate = getLoadedMessages(locale);
    setDict(immediate);
    if (locale !== 'en' && immediate === EN_MESSAGES) {
      void loadLocaleMessages(locale).then((loaded) => {
        if (active) {
          setDict(loaded);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      t: (key, vars) => formatMessage(dict, key, vars),
    }),
    [locale, dict],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
