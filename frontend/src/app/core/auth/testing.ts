import { Provider, computed, signal } from '@angular/core';
import type { Me } from '../api/models';
import { AuthService, AuthStatus } from './auth.service';

export const TEST_USER: Me = {
  id: '0190a1b2-0000-7000-8000-000000000001',
  name: 'Long Vu Thanh',
  email: 'long@example.com',
  uiLanguage: 'en',
  nativeLanguage: 'vi',
};

/** For specs that render app pages: an AuthService with a fixed session and no HTTP. */
export function provideFakeAuth(user: Me | null = TEST_USER): Provider {
  const current = signal(user);
  const fake: Partial<AuthService> = {
    user: current.asReadonly(),
    status: computed<AuthStatus>(() => (current() ? 'signed-in' : 'signed-out')),
    load: () => Promise.resolve(),
    whenKnown: () => Promise.resolve(current() ? 'signed-in' : 'signed-out'),
    passkeysSupported: () => false,
    sessionEnded: () => current.set(null),
    logout: () => {
      current.set(null);
      return Promise.resolve();
    },
  };
  return { provide: AuthService, useValue: fake };
}
