import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { apiInterceptor } from '../../core/api/api.interceptor';
import { provideFakeAuth } from '../../core/auth/testing';
import type { LineMap } from '../../core/api/models';
import {
  CATALOG_COURSES_FIXTURE,
  ENROLLMENTS_FIXTURE,
  LINES_FIXTURE,
  stationDetailFixture,
} from './data/lines.fixtures';
import { LinesPage } from './lines-page';

describe('LinesPage', () => {
  let backend: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'auth', children: [] },
          { path: 'lines', component: LinesPage },
          { path: 'lines/:courseId', component: LinesPage },
          { path: 'practice/:stationId', children: [] },
        ]),
        provideFakeAuth(),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => backend.verify());

  const el = () => harness.routeNativeElement as HTMLElement;
  const router = () => TestBed.inject(Router);

  /** Answers the enrollment requests every visit makes. */
  function flushEnrollments(enrollments = ENROLLMENTS_FIXTURE) {
    backend.expectOne('/api/learner/me/enrollments').flush(enrollments);
    backend.expectOne('/api/catalog/courses').flush(CATALOG_COURSES_FIXTURE);
  }

  /**
   * Renders and lets navigation finish. Not `whenStable`: that also waits for the requests the
   * page has open, which the test answers afterwards.
   */
  async function settle() {
    for (let i = 0; i < 3; i++) {
      harness.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    harness.detectChanges();
  }

  /** Opens a line and answers its requests: enrollments, the line, then the selected station. */
  async function openLine(url: string, line: LineMap = LINES_FIXTURE['de-a1']) {
    await harness.navigateByUrl(url);
    flushEnrollments();
    backend.expectOne(`/api/lines/${line.courseId}`).flush(line);
    await settle();
    for (const req of backend.match((r) => r.url.startsWith('/api/catalog/stations/'))) {
      req.flush(stationDetailFixture(req.request.url.split('/').at(-1)!)!);
    }
    await settle();
  }

  const row = (id: string) =>
    el().querySelector(`button[data-station="${id}"]`) as HTMLButtonElement;
  const detailHeading = () => el().querySelector('app-station-detail h2')?.textContent;

  it('shows an empty state with a way to start a line when the learner follows none', async () => {
    await harness.navigateByUrl('/lines');
    flushEnrollments([]);
    await settle();

    expect(el().textContent).toContain('No lines yet');
    const start = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Start a new line'),
    )!;
    start.click();
    await settle();
    backend.expectOne('/api/catalog/courses').flush(CATALOG_COURSES_FIXTURE);
    await settle();

    expect(el().querySelector('dialog')?.open).toBe(true);
    expect(el().querySelectorAll('dialog li').length).toBe(2);
  });

  it('opens the most recently active line', async () => {
    await harness.navigateByUrl('/lines');
    flushEnrollments([...ENROLLMENTS_FIXTURE].reverse());
    await settle();

    expect(router().url).toBe('/lines/en-b1');
    // The route with an id is a new page, which loads the enrollments again.
    flushEnrollments([...ENROLLMENTS_FIXTURE].reverse());
    backend.expectOne('/api/lines/en-b1').flush(LINES_FIXTURE['en-b1']);
    await settle();
    backend
      .expectOne('/api/catalog/stations/en-b1-phrasal-verbs-at-work')
      .flush(stationDetailFixture('en-b1-phrasal-verbs-at-work')!);

    expect(detailHeading()).toBe('Phrasal verbs at work');
  });

  it('draws the line with tabs, summary and the now station selected', async () => {
    await openLine('/lines/de-a1');

    const tabs = Array.from(el().querySelectorAll('app-course-tabs a'));
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['A1 Deutsch', 'B1 English']);
    expect(tabs[0].getAttribute('aria-current')).toBe('page');
    expect(el().querySelector('app-line-summary')?.textContent).toContain('24 / 40');
    expect(row('de-a1-am-bahnhof').getAttribute('aria-current')).toBe('true');
    expect(detailHeading()).toBe('Am Bahnhof');
    expect(el().textContent).toContain('Start lesson');
  });

  it('selects the station in the query string, and keeps a new selection there', async () => {
    await openLine('/lines/de-a1?station=de-a1-zahlen');

    expect(detailHeading()).toBe('Zahlen');
    expect(el().textContent).toContain('Practise again');

    row('de-a1-einkaufen').click();
    await settle();
    expect(router().url).toBe('/lines/de-a1?station=de-a1-einkaufen');
    backend
      .expectOne('/api/catalog/stations/de-a1-einkaufen')
      .flush(stationDetailFixture('de-a1-einkaufen')!);
    await settle();

    expect(detailHeading()).toBe('Einkaufen');
    expect(el().textContent).toContain('Unlocks after Am Bahnhof');
  });

  it('falls back to the now station when the query names another line', async () => {
    await openLine('/lines/de-a1?station=en-b1-small-talk');

    expect(detailHeading()).toBe('Am Bahnhof');
  });

  it('says what is missing when progress could not be loaded', async () => {
    const line = LINES_FIXTURE['de-a1'];
    await openLine('/lines/de-a1', {
      ...line,
      summary: null,
      missing: ['learner'],
      zones: line.zones.map((z) => ({
        ...z,
        stations: z.stations.map((s) => ({ ...s, state: null })),
      })),
    });

    expect(el().textContent).toContain("Your progress couldn't be loaded");
    expect(el().querySelector('app-line-summary')).toBeNull();
    expect(detailHeading()).toBe('Hallo!');
  });

  it('offers to start a line the learner does not follow', async () => {
    await harness.navigateByUrl('/lines/en-b1');
    flushEnrollments(ENROLLMENTS_FIXTURE.slice(0, 1));
    backend
      .expectOne('/api/lines/en-b1')
      .flush({ code: 'not-enrolled' }, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(el().textContent).toContain("You haven't started this line yet.");
    const start = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Start at the first station'),
    )!;
    start.click();
    backend.expectOne('/api/learner/me/enrollments').flush(ENROLLMENTS_FIXTURE[1]);
    await settle();

    flushEnrollments();
    backend.expectOne('/api/lines/en-b1').flush(LINES_FIXTURE['en-b1']);
    await settle();
    backend
      .expectOne('/api/catalog/stations/en-b1-phrasal-verbs-at-work')
      .flush(stationDetailFixture('en-b1-phrasal-verbs-at-work')!);

    expect(row('en-b1-phrasal-verbs-at-work').textContent).toContain('You are here');
  });

  it('says so when the line does not exist', async () => {
    await harness.navigateByUrl('/lines/xx-c2');
    flushEnrollments();
    backend
      .expectOne('/api/lines/xx-c2')
      .flush({ code: 'unknown-course' }, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(el().textContent).toContain('There is no such line.');
  });
});
