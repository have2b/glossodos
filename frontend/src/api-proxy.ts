import type { RequestHandler } from 'express';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

// Hop-by-hop headers (RFC 9110 §7.6.1), plus ones fetch sets itself.
const SKIP_REQUEST = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);
// fetch already decoded the body, so the upstream encoding and length no longer apply.
const SKIP_RESPONSE = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-encoding',
  'content-length',
  'set-cookie',
]);

/**
 * Forwards `/api/*` to the gateway, so the browser keeps talking to its own origin in production
 * just like with the dev-server proxy (proxy.conf.mjs): no CORS, and first-party cookies.
 */
export function apiProxy(gatewayUrl: string): RequestHandler {
  const base = new URL(gatewayUrl);

  return (req, res) => {
    const target = new URL(req.originalUrl, base);

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (value === undefined || SKIP_REQUEST.has(name)) continue;
      for (const v of Array.isArray(value) ? value : [value]) headers.append(name, v);
    }
    if (req.headers.host) headers.set('x-forwarded-host', req.headers.host);
    headers.set('x-forwarded-proto', req.protocol);

    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const init: RequestInit & { duplex?: 'half' } = {
      method: req.method,
      headers,
      redirect: 'manual',
      ...(hasBody && { body: Readable.toWeb(req) as unknown as BodyInit, duplex: 'half' }),
    };

    fetch(target, init)
      .then((upstream) => {
        res.status(upstream.status);
        upstream.headers.forEach((value, name) => {
          if (!SKIP_RESPONSE.has(name)) res.setHeader(name, value);
        });
        const cookies = upstream.headers.getSetCookie();
        if (cookies.length > 0) res.setHeader('set-cookie', cookies);

        if (upstream.body) {
          Readable.fromWeb(upstream.body as NodeReadableStream).pipe(res);
        } else {
          res.end();
        }
      })
      .catch((error: unknown) => {
        console.error(`API proxy to ${target.origin} failed`, error);
        if (!res.headersSent) {
          res.status(502).json({ title: 'Bad Gateway', status: 502 });
        } else {
          res.end();
        }
      });
  };
}
