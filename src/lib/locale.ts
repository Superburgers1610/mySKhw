import { LOCALES, isLocale, pickLocale } from '@/domain/locale';
import type { AppLocale } from '@/domain/types';
import { LOCALE_COOKIE, PSEUDO_COOKIE } from './brand';

// The UI language in the browser. The app's pages are static files, so they can't ask the server
// (src/i18n/request.ts) which language to use; this picks it the same way: the cookie, else the
// browser's languages (what Accept-Language is made from).

const cookie = (name: string) => document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1];

export function readLocale(): AppLocale {
  const saved = cookie(LOCALE_COOKIE);
  return isLocale(saved) ? saved : pickLocale(navigator.languages.join(','));
}

/** Dev Tool pseudo-locale: dev builds only, on top of English. */
export const readPseudo = () =>
  process.env.NEXT_PUBLIC_DEV_TOOLS === 'true' && cookie(PSEUDO_COOKIE) === '1';

const listeners = new Set<() => void>();
export function onLocaleChange(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Saves the language (or pseudo) cookie; <html lang> and the app's messages follow at once. */
export function writeLangCookie(name: typeof LOCALE_COOKIE | typeof PSEUDO_COOKIE, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = readLocale();
  listeners.forEach((fn) => fn());
}

/** Inline <head> script: <html lang> before first paint, so the :lang(th) type sizes never jump. */
export const langBootstrapScript = `(function(){try{var m=document.cookie.match(/(?:^|; )${LOCALE_COOKIE}=([^;]*)/),s=${JSON.stringify(
  LOCALES,
)},l=m&&s.indexOf(m[1])>=0?m[1]:'',a=navigator.languages||[];for(var i=0;i<a.length&&!l;i++){var b=a[i].toLowerCase().split('-')[0];if(s.indexOf(b)>=0)l=b}document.documentElement.lang=l||${JSON.stringify(
  pickLocale(''),
)}}catch(e){}})()`;
