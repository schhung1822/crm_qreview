// Cấu hình ngôn ngữ - nguồn chân lý cho i18n UI. Hiện chỉ hỗ trợ tiếng Việt.

export const locales = ['vi'] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = 'vi';

export const localeNames: Record<Locale, { native: string; flag: string }> = {
  vi: { native: 'Tiếng Việt', flag: '🇻🇳' },
};
