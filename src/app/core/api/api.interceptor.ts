import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL } from './api-base-url';
import { toApiError } from './api-error';

/**
 * For requests to the API only (not assets or other hosts):
 * - sends cookies (`withCredentials`), which the session cookie needs from phase 1;
 * - turns every HTTP failure into an `ApiError`.
 * Phase 1 adds the CSRF header and the 401 → sign-in redirect here.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!isApiUrl(req.url, base)) return next(req);

  return next(req.clone({ withCredentials: true })).pipe(
    catchError((error: unknown) =>
      throwError(() => (error instanceof HttpErrorResponse ? toApiError(error) : error)),
    ),
  );
};

/** `/api` and `/api/…`, but not `/apis` or `/api-docs`. */
function isApiUrl(url: string, base: string): boolean {
  return url === base || url.startsWith(base.endsWith('/') ? base : `${base}/`);
}
