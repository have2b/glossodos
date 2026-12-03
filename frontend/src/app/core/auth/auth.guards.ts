import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { safeReturnUrl } from './return-url';

/**
 * On the app shell: signed-out users go to `/auth?returnUrl=<where they wanted to go>`.
 * On the server it lets everything through: user pages render in the browser (RenderMode.Client).
 */
export const authGuard: CanMatchFn = async () => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
  // Everything injected before the first await: after it, there is no injection context.
  const router = inject(Router);
  if ((await inject(AuthService).whenKnown()) === 'signed-in') return true;

  const attempted = router.currentNavigation()?.extractedUrl.toString();
  const returnUrl = safeReturnUrl(attempted, '');
  return router.createUrlTree(['/auth'], { queryParams: returnUrl ? { returnUrl } : {} });
};

/** On `/auth`: signed-in users don't need it; send them on (to `returnUrl` or home). */
export const guestGuard: CanActivateFn = async (route) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
  // Everything injected before the first await: after it, there is no injection context.
  const router = inject(Router);
  if ((await inject(AuthService).whenKnown()) !== 'signed-in') return true;
  return router.parseUrl(safeReturnUrl(route.queryParamMap.get('returnUrl')));
};
