import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Settings } from '../api/models';
import { provideFakeAuth } from '../auth/testing';
import { ToastService } from '../../shared/ui/toast/toast.service';
import { SettingsStore } from './settings.store';

const URL = '/api/learner/me/settings';

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

const SETTINGS: Settings = {
  dailyGoalXp: 30,
  reminderEnabled: true,
  reminderTime: '19:00',
  timezone: zone,
  newCardsPerDay: 10,
  uiLanguage: 'en',
  soundEffects: true,
  showIpa: true,
  listeningExercises: true,
};

describe('SettingsStore', () => {
  let backend: HttpTestingController;

  function setUp(signedIn = true): SettingsStore {
    TestBed.configureTestingModule({
      providers: [
        provideFakeAuth(signedIn ? undefined : null),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LOCALE_ID, useValue: 'en-US' },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    const store = TestBed.inject(SettingsStore);
    store.start();
    TestBed.tick();
    return store;
  }

  async function loaded(settings: Settings = SETTINGS): Promise<SettingsStore> {
    const store = setUp();
    backend.expectOne({ method: 'GET', url: URL }).flush(settings);
    await Promise.resolve();
    return store;
  }

  afterEach(() => backend.verify());

  it('loads once signed in, with IPA and sound on until then', async () => {
    const store = setUp();
    expect(store.showIpa()).toBe(true);
    expect(store.soundEffects()).toBe(true);

    backend
      .expectOne({ method: 'GET', url: URL })
      .flush({ ...SETTINGS, showIpa: false, soundEffects: false });
    await Promise.resolve();

    expect(store.showIpa()).toBe(false);
    expect(store.soundEffects()).toBe(false);
  });

  it('loads nothing when signed out', () => {
    const store = setUp(false);
    backend.expectNone(URL);
    expect(store.settings()).toBeNull();
  });

  it('shows a change at once and keeps what the server saved', async () => {
    const store = await loaded();

    const saving = store.update({ dailyGoalXp: 50 });
    expect(store.settings()?.dailyGoalXp).toBe(50);
    const request = backend.expectOne({ method: 'PATCH', url: URL });
    expect(request.request.body).toEqual({ dailyGoalXp: 50 });
    request.flush({ ...SETTINGS, dailyGoalXp: 50 });

    expect(await saving).toBe(true);
    expect(store.settings()?.dailyGoalXp).toBe(50);
  });

  it('rolls back only the failed change and says so', async () => {
    const store = await loaded();
    const toasts = TestBed.inject(ToastService);

    const goal = store.update({ dailyGoalXp: 80 });
    const sound = store.update({ soundEffects: false });
    const [first, second] = backend.match({ method: 'PATCH', url: URL });
    first.flush(null, { status: 500, statusText: 'Server Error' });
    expect(await goal).toBe(false);

    // The goal is back; the sound change, still on its way, stays.
    expect(store.settings()?.dailyGoalXp).toBe(30);
    expect(store.settings()?.soundEffects).toBe(false);
    expect(toasts.toasts()).toHaveLength(1);
    expect(toasts.toasts()[0].tone).toBe('bad');

    second.flush({ ...SETTINGS, soundEffects: false });
    expect(await sound).toBe(true);
  });

  it('brings the time zone and language in step with the device', async () => {
    const store = setUp();
    backend
      .expectOne({ method: 'GET', url: URL })
      .flush({ ...SETTINGS, timezone: 'UTC', uiLanguage: 'vi' });
    await Promise.resolve();

    const sync = backend.expectOne({ method: 'PATCH', url: URL });
    const expected: Partial<Settings> = { uiLanguage: 'en' };
    if (zone !== 'UTC') expected.timezone = zone;
    expect(sync.request.body).toEqual(expected);
    sync.flush({ ...SETTINGS, ...expected });
    await Promise.resolve();

    expect(store.settings()?.uiLanguage).toBe('en');
  });
});
