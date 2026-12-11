import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { ProgressData } from '../../core/api/models';
import { formatDuration } from './components/stat-tiles';
import { PROGRESS_FIXTURE } from './data/progress.fixtures';
import { ProgressPage } from './progress-page';

describe('ProgressPage', () => {
  let backend: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'progress', component: ProgressPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => backend.verify());

  const el = () => harness.routeNativeElement as HTMLElement;
  const text = () => el().textContent ?? '';

  async function settle() {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function open(progress: ProgressData = PROGRESS_FIXTURE) {
    await harness.navigateByUrl('/progress');
    backend.expectOne((r) => r.url === '/api/progress').flush(progress);
    await settle();
  }

  it('shows the four numbers', async () => {
    await open();
    const tiles = el().querySelector('app-stat-tiles')!.textContent!;

    expect(tiles).toContain('12 d');
    expect(tiles).toContain('Best: 31 d');
    expect(tiles).toContain('486');
    expect(tiles).toContain('+38 this week');
    expect(tiles).toContain('14 h 20 min');
    expect(tiles).toContain('Since Mar 2026');
    expect(tiles).toContain('87%');
    expect(tiles).toContain('+4 pts vs last month');
  });

  it('draws the cards: XP, level line, activity and skills with the insight', async () => {
    await open();

    expect(el().querySelectorAll('app-bar-chart rect').length).toBeGreaterThanOrEqual(7);
    expect(text()).toContain('This week');
    expect(text()).toContain('Last week');
    expect(el().querySelectorAll('app-level-line-card ul > li').length).toBe(2);
    expect(text()).toContain('60% to A2');
    expect(text()).toContain('142 active days');
    expect(el().querySelectorAll('app-heatmap [role="img"] i').length).toBe(182);
    expect(el().querySelectorAll('app-skills-card app-progress-bar').length).toBe(4);
    expect(text()).toContain('Speaking is your slowest skill.');
  });

  it('switches to the last 30 days and keeps the page while loading', async () => {
    await open();

    const month = [...el().querySelectorAll('app-segmented button')].find((b) =>
      b.textContent?.includes('Month'),
    ) as HTMLButtonElement;
    month.click();
    TestBed.tick();
    const request = backend.expectOne((r) => r.url === '/api/progress');
    expect(request.request.params.get('range')).toBe('month');
    harness.detectChanges();
    expect(el().querySelector('app-stat-tiles')).toBeTruthy();

    const days = Array.from({ length: 30 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      xp: i,
      previous: 0,
    }));
    request.flush({ ...PROGRESS_FIXTURE, xp: { goal: 50, days } });
    await settle();

    expect(text()).toContain('Last 30 days');
    expect(text()).toContain('435');
  });

  it('keeps the other cards when progress did not answer', async () => {
    await open({
      ...PROGRESS_FIXTURE,
      tiles: {
        ...PROGRESS_FIXTURE.tiles,
        streak: null,
        bestStreak: null,
        seconds: null,
        since: null,
      },
      xp: null,
      heatmap: null,
      skills: null,
      insight: null,
      missing: ['progress'],
    });

    expect(el().querySelectorAll('app-missing-part').length).toBe(3);
    expect(el().querySelector('app-level-line-card')).toBeTruthy();
    expect(el().querySelector('app-stat-tiles')?.textContent).toContain('486');
    expect(el().querySelector('app-stat-tiles')?.textContent).toContain('–');
  });

  it('says not practised yet for a skill without answers', async () => {
    await open({
      ...PROGRESS_FIXTURE,
      skills: {
        ...PROGRESS_FIXTURE.skills!,
        scores: { ...PROGRESS_FIXTURE.skills!.scores, speaking: null },
      },
      insight: null,
    });

    expect(el().querySelector('app-skills-card')?.textContent).toContain('not practised yet');
    expect(text()).not.toContain('slowest skill');
  });

  it('says when progress could not be loaded, and tries again', async () => {
    await harness.navigateByUrl('/progress');
    backend
      .expectOne((r) => r.url === '/api/progress')
      .flush(null, { status: 503, statusText: 'Unavailable' });
    await settle();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      "Your progress couldn't be loaded.",
    );
    [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Try again'))!.click();
    TestBed.tick();
    backend.expectOne((r) => r.url === '/api/progress').flush(PROGRESS_FIXTURE);
    await settle();

    expect(el().querySelector('app-stat-tiles')).toBeTruthy();
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [45 * 60, '45 min'],
    [3600, '1 h 0 min'],
    [14 * 3600 + 20 * 60 + 20, '14 h 20 min'],
  ])('%d s → %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});
