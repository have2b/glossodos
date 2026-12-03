import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // Public and the same for everyone, so they're rendered once at build time.
  { path: 'auth', renderMode: RenderMode.Prerender },
  { path: 'auth/forgot', renderMode: RenderMode.Prerender },
  // Reads the email and token from the link's query string, so it renders in the browser.
  { path: 'auth/reset', renderMode: RenderMode.Client },
  // Everything else is personal and needs the session cookie, which only the browser has:
  // the server never renders a user's data.
  { path: '**', renderMode: RenderMode.Client },
];
