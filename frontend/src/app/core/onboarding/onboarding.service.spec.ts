import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { apiInterceptor } from '../api/api.interceptor';
import { provideFakeAuth } from '../auth/testing';
import { LEARNER_WAIT, OnboardingService } from './onboarding.service';

describe('OnboardingService', () => {
  let service: OnboardingService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        provideFakeAuth(),
      ],
    });
    service = TestBed.inject(OnboardingService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  const flushMe = (onboarded: boolean) =>
    backend.expectOne('/api/learner/me').flush({ onboarded, displayName: 'Linh' });

  it('asks the server once, then remembers', async () => {
    const first = service.onboarded();
    flushMe(true);
    expect(await first).toBe(true);

    expect(await service.onboarded()).toBe(true);
  });

  it('counts a learner row still on its way as not onboarded, and asks again later', async () => {
    const first = service.onboarded();
    backend.expectOne('/api/learner/me').flush(null, { status: 404, statusText: 'Not Found' });
    expect(await first).toBe(false);

    const second = service.onboarded();
    flushMe(false);
    expect(await second).toBe(false);
  });

  it('never locks the learner out when the check fails', async () => {
    const check = service.onboarded();
    backend
      .expectOne('/api/learner/me')
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    expect(await check).toBe(true);
  });

  it('finishing waits for the learner row, then is remembered', async () => {
    vi.useFakeTimers();
    try {
      const done = service.finish();
      backend
        .expectOne({ method: 'POST', url: '/api/learner/me/onboarding' })
        .flush(null, { status: 404, statusText: 'Not Found' });
      await vi.advanceTimersByTimeAsync(LEARNER_WAIT.ms);
      backend
        .expectOne({ method: 'POST', url: '/api/learner/me/onboarding' })
        .flush(null, { status: 204, statusText: 'No Content' });
      await done;
    } finally {
      vi.useRealTimers();
    }

    expect(await service.onboarded()).toBe(true);
  });

  it('saves the language, then the goal with the time zone', async () => {
    const saved = service.saveChoices('vi', 50);
    const profile = backend.expectOne({ method: 'PATCH', url: '/api/learner/me/profile' });
    expect(profile.request.body).toEqual({ nativeLanguage: 'vi' });
    profile.flush({});
    const settings = await vi.waitFor(() =>
      backend.expectOne({ method: 'PATCH', url: '/api/learner/me/settings' }),
    );
    expect(settings.request.body.dailyGoalXp).toBe(50);
    expect(settings.request.body.timezone).toBeTruthy();
    settings.flush({});
    await saved;
  });
});
