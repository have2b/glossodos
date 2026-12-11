import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injector, LOCALE_ID, inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { API_BASE_URL } from './api-base-url';
import { ApiError, toApiError } from './api-error';

/** The gateway refuses state-changing requests without it (CSRF protection, see Gateway/Auth/Csrf.cs). */
export const CSRF_HEADER = 'X-Glossodos-CSRF';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * For requests to the API only (not assets or other hosts):
 * - sends cookies (`withCredentials`): the session is an HttpOnly cookie;
 * - adds the CSRF header to state-changing requests;
 * - asks for text in the language this build was made for (`Accept-Language`): services answer
 *   subtitles, descriptions and translations in it;
 * - turns every HTTP failure into an `ApiError`;
 * - on 401 outside `/api/auth`, the session has ended: clears the user and goes to sign-in,
 *   coming back here afterwards.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!isApiUrl(req.url, base)) return next(req);

  // Resolved lazily: AuthService itself uses HttpClient.
  const injector = inject(Injector);
  const headers: Record<string, string> = { 'Accept-Language': inject(LOCALE_ID) };
  if (!SAFE_METHODS.has(req.method)) headers[CSRF_HEADER] = '1';
  const request = req.clone({ withCredentials: true, setHeaders: headers });

  return next(request).pipe(
    catchError((error: unknown) => {
      const apiError = error instanceof HttpErrorResponse ? toApiError(error) : error;
      if (
        apiError instanceof ApiError &&
        apiError.kind === 'unauthorized' &&
        !isApiUrl(req.url, `${base}/auth`)
      ) {
        sessionEnded(injector);
      }
      return throwError(() => apiError);
    }),
  );
};

function sessionEnded(injector: Injector): void {
  injector.get(AuthService).sessionEnded();
  const router = injector.get(Router);
  const current = router.url;
  if (current === '/auth' || current.startsWith('/auth?') || current.startsWith('/auth/')) return;
  void router.navigate(['/auth'], { queryParams: { returnUrl: current } });
}

/** `/api` and `/api/…`, but not `/apis` or `/api-docs`. */
export function isApiUrl(url: string, base: string): boolean {
  return url === base || url.startsWith(base.endsWith('/') ? base : `${base}/`);
}
