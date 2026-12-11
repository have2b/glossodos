import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { browserTimeZone } from '../../../core/time/time-zone';
import { PROGRESS_FIXTURE } from './progress.fixtures';
import { ProgressService } from './progress.service';

describe('ProgressService', () => {
  let backend: HttpTestingController;
  let service: ProgressService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ProgressService);
  });

  afterEach(() => backend.verify());

  it('asks for this week by default, in the browser time zone', () => {
    service.progress().subscribe();
    const request = backend.expectOne((r) => r.url === '/api/progress');
    request.flush(PROGRESS_FIXTURE);

    expect(request.request.params.get('range')).toBe('week');
    expect(request.request.params.get('timezone')).toBe(browserTimeZone());
  });

  it('asks for the last 30 days', () => {
    service.progress('month').subscribe();
    const request = backend.expectOne((r) => r.url === '/api/progress');
    request.flush(PROGRESS_FIXTURE);

    expect(request.request.params.get('range')).toBe('month');
  });
});
