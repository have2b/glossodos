import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { KeepAwake, WAKE_INTERVAL_MS } from './keep-awake.service';

describe('KeepAwake', () => {
  let backend: HttpTestingController;
  let visibility: DocumentVisibilityState;

  function setup(platform = 'browser') {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PLATFORM_ID, useValue: platform },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    return TestBed.inject(KeepAwake);
  }

  const wakes = () => backend.match({ method: 'POST', url: '/api/wake' });

  function show(state: DocumentVisibilityState) {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('wakes the backend on start, then every 10 minutes', () => {
    const keepAwake = setup();
    keepAwake.start();
    keepAwake.start(); // only once
    expect(wakes().length).toBe(1);

    vi.advanceTimersByTime(WAKE_INTERVAL_MS - 60_000);
    expect(wakes().length).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(wakes().length).toBe(1);
  });

  it('stops while the tab is hidden and catches up when it comes back', () => {
    setup().start();
    wakes();

    show('hidden');
    vi.advanceTimersByTime(3 * WAKE_INTERVAL_MS);
    expect(wakes().length).toBe(0);

    show('visible');
    expect(wakes().length).toBe(1);
  });

  it('does nothing on the server', () => {
    setup('server').start();
    vi.advanceTimersByTime(WAKE_INTERVAL_MS);
    expect(wakes().length).toBe(0);
  });

  it('ignores a failed ping', () => {
    setup().start();
    wakes()[0].flush(null, { status: 502, statusText: 'Bad Gateway' });
    vi.advanceTimersByTime(WAKE_INTERVAL_MS);
    expect(wakes().length).toBe(1);
  });
});
