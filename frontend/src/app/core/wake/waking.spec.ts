import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../api/api-base-url';
import { SLOW_AFTER_MS, Waking, wakingInterceptor } from './waking';
import { WakingBanner } from './waking-banner';

describe('Waking', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let waking: Waking;

  function setup(platform = 'browser') {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([wakingInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        { provide: PLATFORM_ID, useValue: platform },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    waking = TestBed.inject(Waking);
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('turns on when an API call takes over 3 s, and off when the answers come', () => {
    setup();
    http.get('/api/home').subscribe();
    http.get('/api/shell').subscribe();

    vi.advanceTimersByTime(SLOW_AFTER_MS - 1);
    expect(waking.waking()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(waking.waking()).toBe(true);

    backend.expectOne('/api/home').flush({});
    expect(waking.waking()).toBe(true);
    backend.expectOne('/api/shell').flush(null, { status: 502, statusText: 'Bad Gateway' });
    expect(waking.waking()).toBe(false);
  });

  it('ignores quick calls, other hosts, the wake ping and the server', () => {
    setup();
    http.get('/api/home').subscribe();
    backend.expectOne('/api/home').flush({});
    http.get('https://cdn.example.com/a.mp3').subscribe();
    http.post('/api/wake', null).subscribe();
    vi.advanceTimersByTime(10 * SLOW_AFTER_MS);
    expect(waking.waking()).toBe(false);
    backend.match(() => true).forEach((r) => r.flush(null));

    TestBed.resetTestingModule();
    setup('server');
    http.get('/api/home').subscribe();
    vi.advanceTimersByTime(10 * SLOW_AFTER_MS);
    expect(waking.waking()).toBe(false);
  });

  it('the banner says so while waking', () => {
    setup();
    const fixture = TestBed.createComponent(WakingBanner);
    fixture.detectChanges();
    const region: HTMLElement = fixture.nativeElement.querySelector('[role=status]');
    expect(region.textContent?.trim()).toBe('');

    http.get('/api/home').subscribe();
    vi.advanceTimersByTime(SLOW_AFTER_MS);
    fixture.detectChanges();
    expect(region.textContent).toContain('Waking up the trains');

    backend.expectOne('/api/home').flush({});
    fixture.detectChanges();
    expect(region.textContent?.trim()).toBe('');
  });
});
