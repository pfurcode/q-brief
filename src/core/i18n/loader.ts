import type { SupportedLocale } from '../storage/schema.ts';
import { EN_MESSAGES, type MessageDict, type MessageKey } from './locales/en.ts';

export { EN_MESSAGES, type MessageDict, type MessageKey };

export const SUPPORTED_LOCALES: ReadonlySet<SupportedLocale> = new Set<SupportedLocale>([
  'en',
  'de',
  'fr',
  'es',
  'it',
  'ja',
  'ko',
  'pt_BR',
  'pl',
  'zh_CN',
]);

const loadedLocales = new Map<SupportedLocale, MessageDict>([['en', EN_MESSAGES]]);

export function getLoadedMessages(locale: SupportedLocale): MessageDict {
  return loadedLocales.get(locale) ?? EN_MESSAGES;
}

export async function loadLocaleMessages(locale: SupportedLocale): Promise<MessageDict> {
  const cached = loadedLocales.get(locale);
  if (cached) {
    return cached;
  }

  let dict: MessageDict;
  switch (locale) {
    case 'de':
      dict = (await import('./locales/de.ts')).DE_MESSAGES;
      break;
    case 'fr':
      dict = (await import('./locales/fr.ts')).FR_MESSAGES;
      break;
    case 'es':
      dict = (await import('./locales/es.ts')).ES_MESSAGES;
      break;
    case 'it':
      dict = (await import('./locales/it.ts')).IT_MESSAGES;
      break;
    case 'ja':
      dict = (await import('./locales/ja.ts')).JA_MESSAGES;
      break;
    case 'ko':
      dict = (await import('./locales/ko.ts')).KO_MESSAGES;
      break;
    case 'pt_BR':
      dict = (await import('./locales/pt_BR.ts')).PT_BR_MESSAGES;
      break;
    case 'pl':
      dict = (await import('./locales/pl.ts')).PL_MESSAGES;
      break;
    case 'zh_CN':
      dict = (await import('./locales/zh_CN.ts')).ZH_CN_MESSAGES;
      break;
    default:
      dict = EN_MESSAGES;
      break;
  }

  loadedLocales.set(locale, dict);
  return dict;
}
