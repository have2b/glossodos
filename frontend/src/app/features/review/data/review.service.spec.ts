import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiInterceptor } from '../../../core/api/api.interceptor';
import { provideFakeAuth } from '../../../core/auth/testing';
import { REVIEW_QUEUE_FIXTURE, REVIEW_SUMMARY_FIXTURE } from './review.fixtures';
import { ReviewService } from './review.service';

describe('ReviewService', () => {
  let service: ReviewService;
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
    service = TestBed.inject(ReviewService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('asks for the queue with the browser time zone', async () => {
    const result = firstValueFrom(service.queue(10));
    const request = backend.expectOne((r) => r.url === '/api/review/queue');
    expect(request.request.params.get('limit')).toBe('10');
    expect(request.request.params.get('timezone')).toBeTruthy();
    request.flush(REVIEW_QUEUE_FIXTURE);
    expect((await result).length).toBe(6);
  });

  it('reads the summary', async () => {
    const result = firstValueFrom(service.summary());
    backend.expectOne((r) => r.url === '/api/review/summary').flush(REVIEW_SUMMARY_FIXTURE);
    expect((await result).dueNew).toBe(6);
  });

  it('posts a rating with its review id and the CSRF header', async () => {
    const result = firstValueFrom(service.rate('card-1', 3, 1500, 'r-1'));
    const request = backend.expectOne('/api/review/cards/card-1/review');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ rating: 3, durationMs: 1500, reviewId: 'r-1' });
    expect(request.request.headers.get('X-Glossodos-CSRF')).toBe('1');
    request.flush({
      id: 'card-1',
      state: 'learning',
      due: '2026-12-11T10:10:00Z',
      scheduledDays: 0,
    });
    expect((await result).state).toBe('learning');
  });

  it('adds a word to the deck', async () => {
    const result = firstValueFrom(service.add('de-kaffee', 'de-a1'));
    const request = backend.expectOne('/api/review/cards');
    expect(request.request.body).toEqual({ wordId: 'de-kaffee', courseId: 'de-a1' });
    request.flush({ id: 'c', wordId: 'de-kaffee', created: true });
    expect((await result).created).toBe(true);
  });
});
