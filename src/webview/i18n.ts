export type SupportedLang = 'en' | 'tr';

export type Dict = Record<string, string>;

export interface I18nModule {
  en: Dict;
  tr: Dict;
}

import commonDict from './i18n/common';
import wizardDict from './i18n/wizard';
import settingsDict from './i18n/settings';
import dashboardDict from './i18n/dashboard';

const merged: Record<SupportedLang, Dict> = {
  en: {
    ...commonDict.en,
    ...wizardDict.en,
    ...settingsDict.en,
    ...dashboardDict.en,
  },
  tr: {
    ...commonDict.tr,
    ...wizardDict.tr,
    ...settingsDict.tr,
    ...dashboardDict.tr,
  },
};

let currentLang: SupportedLang = 'en';

export function normalizeLang(raw?: string): SupportedLang {
  if (!raw) {
    return 'en';
  }
  return raw.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

export function setLang(raw?: string): SupportedLang {
  currentLang = normalizeLang(raw);
  return currentLang;
}

export function getLang(): SupportedLang {
  return currentLang;
}

export function t(key: string, params?: Record<string, string | number>): string {
  const dict = merged[currentLang] ?? merged.en;
  let text = dict[key] ?? merged.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return text;
}
