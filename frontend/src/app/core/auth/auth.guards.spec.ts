import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { TEST_USER, provideFakeAuth } from './testing';
import { provideFakeOnboarding } from '../onboarding/testing';

describe('auth guards', () => {
  async function start(signedIn: boolean, onboarded = true) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideFakeAuth(signedIn ? TEST_USER : null),
        provideFakeOnboarding(onboarded),
      ],
    });
    return RouterTestingHarness.create();
  }

  const url = () => TestBed.inject(Router).url;

  it('sends signed-out users to sign-in, remembering where they were going', async () => {
    const harness = await start(false);

    await harness.navigateByUrl('/lines/a1?tab=map');

    expect(url()).toBe('/auth?returnUrl=%2Flines%2Fa1%3Ftab%3Dmap');
  });

  it('lets signed-out users see the auth pages', async () => {
    const harness = await start(false);

    await harness.navigateByUrl('/auth/forgot');

    expect(url()).toBe('/auth/forgot');
  });

  it('lets signed-in users into the app', async () => {
    const harness = await start(true);

    await harness.navigateByUrl('/review');

    expect(url()).toBe('/review');
  });

  it('sends signed-in users away from /auth, to returnUrl when it is safe', async () => {
    const harness = await start(true);

    await harness.navigateByUrl('/auth?returnUrl=%2Fprogress');
    expect(url()).toBe('/progress');

    await harness.navigateByUrl('/auth?returnUrl=%2F%2Fevil.example');
    expect(url()).toBe('/home');
  });

  it('sends a new learner to the first-run flow', async () => {
    const harness = await start(true, false);

    await harness.navigateByUrl('/home');

    expect(url()).toBe('/welcome');
  });
});
