import type { RequestHandler } from 'express';

/** Must match the locales in angular.json → projects.glossodos.i18n. */
export const LOCALES = ['vi', 'en', 'de'] as const;

/** Kept in step with `LANGUAGE_COOKIE` in app/core/i18n/language-cookie.ts. */
const COOKIE = 'glossodos.lang';

/** The language saved in the `glossodos.lang` cookie, if it is one the app ships in. */
export function savedLanguage(cookieHeader: string | undefined): string | null {
  for (const part of (cookieHeader ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name !== COOKIE) continue;
    const language = decodeURIComponent(value.join('='));
    return (LOCALES as readonly string[]).includes(language) ? language : null;
  }
  return null;
}

/**
 * `/` goes to the language last used on this device (the app sets the cookie). Without one, the
 * request goes on and Angular picks a language from Accept-Language.
 */
export const languageRedirect: RequestHandler = (req, res, next) => {
  const language = savedLanguage(req.headers.cookie);
  if (!language) {
    next();
    return;
  }
  res.setHeader('Vary', 'Cookie, Accept-Language');
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(302, `/${language}/`);
};
