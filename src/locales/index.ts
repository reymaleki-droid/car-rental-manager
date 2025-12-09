import en from './en.json';
import ar from './ar.json';

export type Locale = 'en' | 'ar';

const translations: Record<Locale, typeof en> = {
  en,
  ar
};

export const supportedLocales: Locale[] = ['en', 'ar'];
export const defaultLocale: Locale = 'en';

export function getTranslations(locale: Locale = defaultLocale): typeof en {
  return translations[locale] || translations[defaultLocale];
}

export function t(key: string, locale: Locale = defaultLocale): string {
  const keys = key.split('.');
  let value: any = translations[locale] || translations[defaultLocale];
  
  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = value[k];
    } else {
      return key;
    }
  }
  
  return typeof value === 'string' ? value : key;
}

export function createTranslator(locale: Locale = defaultLocale) {
  return (key: string): string => t(key, locale);
}

export default translations;