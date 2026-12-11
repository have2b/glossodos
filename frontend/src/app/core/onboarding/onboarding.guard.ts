import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { OnboardingService } from './onboarding.service';

/** On the app shell: a learner who hasn't been through the first-run flow goes to `/welcome`. */
export const onboardedGuard: CanActivateFn = async () => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
  // Everything injected before the first await: after it, there is no injection context.
  const router = inject(Router);
  return (await inject(OnboardingService).onboarded()) || router.parseUrl('/welcome');
};
