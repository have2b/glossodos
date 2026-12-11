import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';

/** Google Fonts: the stylesheet (dev builds link it; production inlines it) and the font files. */
const FONT_CSS = 'https://fonts.googleapis.com';
const FONT_FILES = 'https://fonts.gstatic.com';

const INLINE_SCRIPT = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
const EXECUTABLE_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'module']);

/**
 * The `sha256-…` sources for the inline scripts of a page: the theme script in index.html and the one
 * the build adds to swap in the deferred stylesheet. JSON scripts (Angular's transfer state) don't run,
 * so they need none. Hashing each response, instead of a nonce, also covers prerendered pages.
 */
export function inlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>();
  for (const [, attributes = '', body] of html.matchAll(INLINE_SCRIPT)) {
    if (/\ssrc\s*=/i.test(` ${attributes}`)) continue;
    const type = /\stype\s*=\s*["']?([^"'\s>]+)/i.exec(` ${attributes}`)?.[1]?.toLowerCase() ?? '';
    if (!EXECUTABLE_TYPES.has(type)) continue;
    hashes.add(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
  }
  return [...hashes];
}

/**
 * The Content-Security-Policy for a page. Scripts only from this origin or with a known hash; styles
 * may be inline (Angular's component styles and `style` bindings need it, and they can't run code).
 * The API is same-origin (`/api` goes through this server), so `connect-src 'self'` covers it.
 * `mediaOrigins` lists where word audio may come from (the audio bucket, when there is one).
 */
export function contentSecurityPolicy(html: string, mediaOrigins: readonly string[] = []): string {
  const media = mediaOrigins.join(' ');
  return [
    `default-src 'self'`,
    `script-src 'self' ${inlineScriptHashes(html).join(' ')}`.trim(),
    `style-src 'self' 'unsafe-inline' ${FONT_CSS}`,
    `font-src 'self' data: ${FONT_FILES}`,
    `img-src 'self' data: blob:`,
    `media-src 'self' blob: ${media}`.trim(),
    `connect-src 'self' ${media}`.trim(),
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');
}

/** The origin (`https://host`) of each URL; anything that isn't a URL is dropped. */
export function origins(...urls: (string | undefined)[]): string[] {
  return urls.flatMap((url) => {
    try {
      return url ? [new URL(url).origin] : [];
    } catch {
      return [];
    }
  });
}

/**
 * Headers for every response. HSTS is ignored by browsers over plain http, so it's safe locally too.
 * The microphone is allowed for this origin only (speaking drills); camera, location and payments never.
 */
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'microphone=(self), camera=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
};
