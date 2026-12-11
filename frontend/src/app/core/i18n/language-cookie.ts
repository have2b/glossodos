/** Read by src/server.ts: `/` redirects to the language last used on this device. */
export const LANGUAGE_COOKIE = 'glossodos.lang';

const YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Remembers `language` (`vi`, `en`, `de`) for the next visit to `/`. Browser only. */
export function rememberLanguage(document: Document, language: string): void {
  const secure = document.location?.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${LANGUAGE_COOKIE}=${encodeURIComponent(language)}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax${secure}`;
}
