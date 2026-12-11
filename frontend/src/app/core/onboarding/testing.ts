import { Provider } from '@angular/core';
import { OnboardingService } from './onboarding.service';

/** For specs that route through the app shell: an OnboardingService with a fixed answer and no HTTP. */
export function provideFakeOnboarding(onboarded = true): Provider {
  const fake: Partial<OnboardingService> = {
    onboarded: () => Promise.resolve(onboarded),
    saveChoices: () => Promise.resolve(),
    enroll: () => Promise.resolve(),
    finish: () => Promise.resolve(),
  };
  return { provide: OnboardingService, useValue: fake };
}
