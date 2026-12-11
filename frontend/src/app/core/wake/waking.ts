import { isPlatformBrowser } from '@angular/common';
import { HttpInterceptorFn } from '@angular/common/http';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { defer, finalize } from 'rxjs';
import { API_BASE_URL } from '../api/api-base-url';
import { isApiUrl } from '../api/api.interceptor';

/** An API call still unanswered after this long is probably waiting for a service to wake up. */
export const SLOW_AFTER_MS = 3000;

/**
 * Whether the backend seems to be waking up. Render puts idle services to sleep, and the first
 * request after that waits for a cold start (up to a minute). `waking` is true while any API call
 * has been pending for over 3 s, so the app can say so instead of looking frozen.
 */
@Injectable({ providedIn: 'root' })
export class Waking {
  private readonly slow = signal(0);
  readonly waking = computed(() => this.slow() > 0);

  /** Starts watching one request; call the returned function when it settles. */
  track(): () => void {
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      this.slow.update((n) => n + 1);
    }, SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      if (late) this.slow.update((n) => n - 1);
    };
  }
}

/** Reports API calls to `Waking` (in the browser; the wake ping itself is left out). */
export const wakingInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!isPlatformBrowser(inject(PLATFORM_ID)) || !isApiUrl(req.url, base)) return next(req);
  if (req.url === `${base}/wake`) return next(req);
  const waking = inject(Waking);
  return defer(() => {
    const settled = waking.track();
    return next(req).pipe(finalize(settled));
  });
};
