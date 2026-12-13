import type { SupportedLocale } from '../storage/schema.ts';
import { DE_MESSAGES } from './locales/de.ts';
import { EN_MESSAGES, type MessageDict, type MessageKey } from './locales/en.ts';
import { ES_MESSAGES } from './locales/es.ts';
import { FR_MESSAGES } from './locales/fr.ts';
import { IT_MESSAGES } from './locales/it.ts';
import { JA_MESSAGES } from './locales/ja.ts';
import { KO_MESSAGES } from './locales/ko.ts';
import { PL_MESSAGES } from './locales/pl.ts';
import { PT_BR_MESSAGES } from './locales/pt_BR.ts';
import { ZH_CN_MESSAGES } from './locales/zh_CN.ts';

export { EN_MESSAGES, type MessageDict, type MessageKey };

export const MESSAGES: Record<SupportedLocale, MessageDict> = {
  en: EN_MESSAGES,
  de: DE_MESSAGES,
  fr: FR_MESSAGES,
  es: ES_MESSAGES,
  it: IT_MESSAGES,
  ja: JA_MESSAGES,
  ko: KO_MESSAGES,
  pt_BR: PT_BR_MESSAGES,
  pl: PL_MESSAGES,
  zh_CN: ZH_CN_MESSAGES,
};
