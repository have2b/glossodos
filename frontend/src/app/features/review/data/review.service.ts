import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import type { ReviewCard, ReviewRating, ReviewSummary } from '../../../core/api/models';
import { REVIEW_QUEUE_FIXTURE, REVIEW_SUMMARY_FIXTURE } from './review.fixtures';

/**
 * Data for the Review page. Returns fixtures until phase 4
 * (`GET /api/review/summary`, `GET /api/review/queue`, `POST /api/review/cards/{id}/review`).
 */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  summary(): Observable<ReviewSummary> {
    return of(REVIEW_SUMMARY_FIXTURE);
  }

  /** Due cards first, then new ones. */
  queue(): Observable<ReviewCard[]> {
    return of(REVIEW_QUEUE_FIXTURE);
  }

  /** Records a rating. The fixture version accepts and forgets it. */
  rate(cardId: string, rating: ReviewRating): Observable<void> {
    return of(undefined);
  }
}
