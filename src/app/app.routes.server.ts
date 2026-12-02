import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // Public and the same for everyone, so it's rendered once at build time.
  { path: 'auth', renderMode: RenderMode.Prerender },
  // Everything else is personal; render in the browser. Revisit after phase 1 (auth).
  { path: '**', renderMode: RenderMode.Client },
];
