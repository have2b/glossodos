import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { HomeData } from '../../core/api/models';
import { ShellDataService } from '../../layout/app-shell/shell-data.service';
import { CELEBRATED_KEY } from './components/daily-goal-card';
import { HOME_FIXTURE } from './data/home.fixtures';
import { HomePage } from './home-page';

describe('HomePage', () => {
  let backend: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    localStorage.removeItem(CELEBRATED_KEY);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'home', component: HomePage },
          { path: 'lines/:courseId', children: [] },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ShellDataService, useValue: { refresh: vi.fn() } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => backend.verify());

  const el = () => harness.routeNativeElement as HTMLElement;
  const text = () => el().textContent ?? '';

  async function open(home: HomeData = HOME_FIXTURE) {
    await harness.navigateByUrl('/home');
    backend.expectOne((r) => r.url === '/api/home').flush(home);
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  it('greets in the course language and shows the day', async () => {
    await open();

    const greeting = el().querySelector('app-greeting h2')!;
    expect(greeting.textContent).toContain('Guten Morgen');
    expect(greeting.textContent).toContain('Long');
    expect(greeting.querySelector('[lang="de"]')).toBeTruthy();
    expect(text()).toContain('Your next interchange is 2 stops away.');
    expect(text()).toContain('Tuesday, December 1');

    const go = el().querySelector<HTMLAnchorElement>('app-next-station-hero a')!;
    expect(go.getAttribute('href')).toBe('/practice/de-a1-am-bahnhof');
    expect(go.textContent).toContain('Continue lesson');
    expect(el().querySelector('app-next-station-hero')?.textContent).toContain('Am Bahnhof');
    expect(el().querySelectorAll('app-next-station-hero li').length).toBe(6);

    expect(el().querySelector('app-ring')?.getAttribute('aria-label')).toBe('30 of 50 XP today');
    expect(text()).toContain('20 XP to go today');
    expect(text()).toContain('24 cards due');
    expect(text()).toContain('18 review · 6 new · ~7 min');
    expect(text()).toContain('Haltestelle');
    expect(text()).toContain('Built from');
    expect(el().querySelectorAll('app-your-lines-card li').length).toBe(2);
    expect(text()).toContain('Station 24 of 40');
    expect(el().querySelector('app-week-chart-card')?.textContent).toContain('82 XP');
    expect(el().querySelector('app-missing-part')).toBeNull();
    // Only Continue lesson is a press button.
    expect(
      el().querySelectorAll('[appButton][variant="press"], .shadow-press').length,
    ).toBeLessThanOrEqual(1);
  });

  it('keeps the other cards when progress and review did not answer', async () => {
    await open({
      ...HOME_FIXTURE,
      goal: null,
      week: null,
      review: null,
      wordOfDay: { ...HOME_FIXTURE.wordOfDay!, inDeck: null },
      missing: ['progress', 'review'],
    });

    expect(el().querySelectorAll('app-missing-part').length).toBe(3);
    expect(el().querySelector('app-next-station-hero')).toBeTruthy();
    expect(el().querySelector('app-word-of-day-card')).toBeTruthy();
    expect(el().querySelector('app-your-lines-card')).toBeTruthy();
  });

  it('offers a first line to a learner without one', async () => {
    await open({
      ...HOME_FIXTURE,
      nextStation: null,
      lines: { enrolled: [], more: { examples: ['Deutsch A1', 'English B1'], count: 2 } },
    });

    expect(text()).toContain('Pick a line and take the first train');
    expect(el().querySelector('app-your-lines-card')).toBeNull();
  });

  it('says when Home could not be loaded, and tries again', async () => {
    await harness.navigateByUrl('/home');
    backend
      .expectOne((r) => r.url === '/api/home')
      .flush(null, { status: 503, statusText: 'Unavailable' });
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain("Home couldn't be loaded.");
    [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Try again'))!.click();
    TestBed.tick();
    backend.expectOne((r) => r.url === '/api/home').flush(HOME_FIXTURE);
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(el().querySelector('app-next-station-hero')).toBeTruthy();
  });

  it('adds the word of the day to the review deck', async () => {
    await open();

    const add = [...el().querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Add to my review deck'),
    )!;
    add.click();
    const post = backend.expectOne('/api/review/cards');
    expect(post.request.body).toEqual({ wordId: 'de-haltestelle', courseId: 'de-a1' });
    post.flush({ id: 'c1', wordId: 'de-haltestelle', created: true });
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(el().querySelector('app-word-of-day-card')?.textContent).toContain(
      'In your review deck',
    );
  });

  it('cheers the first time the goal is reached on a day, and only then', async () => {
    const reached = { ...HOME_FIXTURE, goal: { ...HOME_FIXTURE.goal!, xp: 55 } };
    await open(reached);

    expect(el().querySelector('app-sfx')?.textContent).toContain('GOAL!');
    expect(text()).toContain('Goal reached. See you tomorrow!');
    expect(localStorage.getItem(CELEBRATED_KEY)).toBe('2026-12-01');

    await harness.navigateByUrl('/lines/de-a1');
    await open(reached);

    expect(el().querySelector('app-sfx')).toBeNull();
    expect(text()).toContain('Goal reached. See you tomorrow!');
  });
});
