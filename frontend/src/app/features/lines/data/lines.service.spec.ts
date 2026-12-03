import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiInterceptor } from '../../../core/api/api.interceptor';
import { provideFakeAuth } from '../../../core/auth/testing';
import { HOME_FIXTURE } from '../../home/data/home.fixtures';
import {
  CATALOG_COURSES_FIXTURE,
  ENROLLMENTS_FIXTURE,
  LINES_FIXTURE,
  stationDetailFixture,
} from './lines.fixtures';
import { LinesService } from './lines.service';

describe('LinesService', () => {
  let service: LinesService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideFakeAuth(),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(LinesService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('joins the enrollments with the catalog, keeping the enrollment order', async () => {
    const result = firstValueFrom(service.enrollments());
    backend.expectOne('/api/learner/me/enrollments').flush([...ENROLLMENTS_FIXTURE].reverse());
    backend.expectOne('/api/catalog/courses').flush(CATALOG_COURSES_FIXTURE);

    const courses = await result;
    expect(courses.map((c) => c.id)).toEqual(['en-b1', 'de-a1']);
    expect(courses[1]).toMatchObject({ name: 'Deutsch', currentStationId: 'de-a1-am-bahnhof' });
  });

  it('leaves out enrollments in courses the catalog no longer has', async () => {
    const result = firstValueFrom(service.enrollments());
    backend.expectOne('/api/learner/me/enrollments').flush(ENROLLMENTS_FIXTURE);
    backend.expectOne('/api/catalog/courses').flush(CATALOG_COURSES_FIXTURE.slice(1));

    expect((await result).map((c) => c.id)).toEqual(['en-b1']);
  });

  it('loads a line from the gateway aggregate', async () => {
    const result = firstValueFrom(service.line('de-a1'));
    backend.expectOne('/api/lines/de-a1').flush(LINES_FIXTURE['de-a1']);

    const stations = (await result).zones.flatMap((z) => z.stations);
    expect(stations.find((s) => s.state === 'now')?.name).toBe('Am Bahnhof');
  });

  it('reports a line the learner does not follow as not-found with its code', async () => {
    const result = firstValueFrom(service.line('en-b1')).catch((e: unknown) => e);
    backend
      .expectOne('/api/lines/en-b1')
      .flush({ code: 'not-enrolled' }, { status: 404, statusText: 'Not Found' });

    expect(await result).toMatchObject({ kind: 'not-found', code: 'not-enrolled' });
  });

  it('enrolls with a POST that carries the CSRF header', async () => {
    const result = firstValueFrom(service.enroll('en-b1'));
    const req = backend.expectOne('/api/learner/me/enrollments');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ courseId: 'en-b1' });
    expect(req.request.headers.get('X-Glossodos-CSRF')).toBe('1');
    req.flush(ENROLLMENTS_FIXTURE[1], { status: 201, statusText: 'Created' });

    expect((await result).courseId).toBe('en-b1');
  });

  it('loads station details', async () => {
    const result = firstValueFrom(service.station('de-a1-am-bahnhof'));
    backend
      .expectOne('/api/catalog/stations/de-a1-am-bahnhof')
      .flush(stationDetailFixture('de-a1-am-bahnhof')!);

    expect((await result).words.length).toBe(6);
  });

  it('uses the station ids the Home fixture uses too', () => {
    const ids = LINES_FIXTURE['de-a1'].zones.flatMap((z) => z.stations.map((s) => s.id));

    expect(ids).toContain('de-a1-ich-heisse');
    for (const stop of HOME_FIXTURE.nextStation!.track) expect(ids).toContain(stop.id);
  });
});
