import { InjectionToken } from '@angular/core';

/**
 * Where the backend gateway is mounted. Relative, so the browser stays same-origin:
 * in development `ng serve` proxies it to the gateway (see proxy.conf.mjs), in production
 * the gateway serves it on the same host.
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => '/api',
});
