import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { apiProxy } from './api-proxy';
import { languageRedirect } from './language-redirect';
import { contentSecurityPolicy, origins, securityHeaders } from './security-headers';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

app.disable('x-powered-by');
// Where course audio is served from (R2's public URL; the local audio container under Aspire).
const audioOrigins = origins(process.env['AUDIO_URL']);

app.use(securityHeaders);

/**
 * In production the SSR server forwards /api to the backend gateway (GATEWAY_URL). In development
 * `ng serve` does this through proxy.conf.mjs, so GATEWAY_URL stays unset there.
 */
const gatewayUrl = process.env['GATEWAY_URL'];
if (gatewayUrl) {
  app.use('/api', apiProxy(gatewayUrl));
}

/**
 * `/` goes to the language last used on this device (cookie `glossodos.lang`).
 */
app.get('/', languageRedirect);

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then(async (response) => {
      if (!response) return next();
      if (!response.headers.get('content-type')?.startsWith('text/html')) {
        return writeResponseToNodeResponse(response, res);
      }
      // Pages get a CSP that allows exactly their own inline scripts (see security-headers.ts).
      const html = await response.text();
      const page = new Response(html, response);
      page.headers.set('Content-Security-Policy', contentSecurityPolicy(html, audioOrigins));
      return writeResponseToNodeResponse(page, res);
    })
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
