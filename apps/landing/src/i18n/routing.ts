import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['fa', 'en'],
  defaultLocale: 'fa',
  localePrefix: 'as-needed', // "/" is Persian, "/en" is English
  localeDetection: false, // no Accept-Language sniffing: the brand's home is Persian
});

export type Locale = (typeof routing.locales)[number];
