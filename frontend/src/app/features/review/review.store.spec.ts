import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import type { ReviewCard, ReviewedCard } from '../../core/api/models';
import { REVIEW_QUEUE_FIXTURE, REVIEW_SUMMARY_FIXTURE } from './data/review.fixtures';
import { ReviewService } from './data/review.service';
import { ReviewStore } from './review.store';

/** A review API answering from the fixtures, recording ratings. */
class FakeApi {
  queues: ReviewCard[][] = [REVIEW_QUEUE_FIXTURE.slice(0, 4), []];
  ratings: { cardId: string; rating: number; reviewId: string }[] = [];
  failRatings = 0;

  queue(): Observable<ReviewCard[]> {
    return of(this.queues.shift() ?? []);
  }
  summary() {
    return of(REVIEW_SUMMARY_FIXTURE);
  }
  rate(cardId: string, rating: number, _: number, reviewId: string): Observable<ReviewedCard> {
    this.ratings.push({ cardId, rating, reviewId });
    if (this.failRatings > 0) {
      this.failRatings--;
      return throwError(() => new Error('offline'));
    }
    return of({ id: cardId, state: 'review', due: '2026-12-12T00:00:00Z', scheduledDays: 1 });
  }
}

describe('ReviewStore', () => {
  let api: FakeApi;
  let store: ReviewStore;

  beforeEach(() => {
    api = new FakeApi();
    TestBed.configureTestingModule({
      providers: [ReviewStore, { provide: ReviewService, useValue: api }],
    });
    store = TestBed.inject(ReviewStore);
  });

  afterEach(() => vi.useRealTimers());

  it('shows the first card face down', async () => {
    await store.start();
    expect(store.phase()).toBe('reviewing');
    expect(store.card()?.word).toBe('Bahnhof');
    expect(store.flipped()).toBe(false);
    expect(store.summary()?.dueReview).toBe(18);
  });

  it('only rates a card once it has been turned over', async () => {
    await store.start();
    store.rate(3);
    expect(api.ratings).toEqual([]);

    store.flip();
    store.rate(3);
    expect(api.ratings.map((r) => [r.cardId, r.rating])).toEqual([['card-bahnhof', 3]]);
    expect(store.card()?.word).toBe('Fahrkarte');
    expect(store.flipped()).toBe(false);
    expect(store.movedOn()).toBe(1);
  });

  it('brings an Again card back at the end of the session', async () => {
    await store.start();
    store.flip();
    store.rate(1);
    const ids = store.cards().map((c) => c.id);
    expect(ids.at(-1)).toBe('card-bahnhof');
    expect(store.movedOn()).toBe(0);
  });

  it('refills when few cards are left, without repeating rated ones', async () => {
    api.queues = [
      REVIEW_QUEUE_FIXTURE.slice(0, 3),
      [REVIEW_QUEUE_FIXTURE[0], REVIEW_QUEUE_FIXTURE[3]],
      [],
    ];
    await store.start();
    store.flip();
    store.rate(3);
    await Promise.resolve();
    expect(store.cards().map((c) => c.id)).toEqual([
      'card-bahnhof',
      'card-fahrkarte',
      'card-gleis',
      'card-umsteigen',
    ]);
  });

  it('is done when the queue runs out', async () => {
    api.queues = [REVIEW_QUEUE_FIXTURE.slice(0, 1), []];
    await store.start();
    store.flip();
    store.rate(4);
    await vi.waitFor(() => expect(store.phase()).toBe('done'));
    expect(store.reviewed()).toBe(1);
  });

  it('is done straight away with nothing due', async () => {
    api.queues = [[]];
    await store.start();
    expect(store.phase()).toBe('done');
  });

  it('retries a failed rating with the same review id', async () => {
    vi.useFakeTimers();
    api.failRatings = 1;
    await store.start();
    store.flip();
    store.rate(2);
    await vi.runAllTimersAsync();
    expect(api.ratings).toHaveLength(2);
    expect(api.ratings[0].reviewId).toBe(api.ratings[1].reviewId);
    expect(store.unsaved()).toBe(0);
  });

  it('reports ratings it could not save, and retries on demand', async () => {
    vi.useFakeTimers();
    api.failRatings = 4;
    await store.start();
    store.flip();
    store.rate(3);
    await vi.runAllTimersAsync();
    expect(store.unsaved()).toBe(1);

    store.retryUnsaved();
    await vi.runAllTimersAsync();
    expect(store.unsaved()).toBe(0);
    expect(api.ratings).toHaveLength(5);
  });

  it('fails when the queue cannot be loaded', async () => {
    api.queue = () => throwError(() => new Error('down'));
    await store.start();
    expect(store.phase()).toBe('error');
  });
});
