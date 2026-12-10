import { getTranslations } from 'next-intl/server';
import type fa from '../messages/fa.json';

export type SiteCopy = (typeof fa)['site'];
export type StoryCopy = (typeof fa)['story'];
/** Page copy as one typed object (lists included). Both locales share the Persian file's shape. */
export const siteCopy = async (locale: string) =>
  (await getTranslations({ locale })).raw('site') as SiteCopy;
export const storyCopy = async (locale: string) =>
  (await getTranslations({ locale })).raw('story') as StoryCopy;
