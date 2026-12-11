import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import type {
  AddedCard,
  ReviewCard,
  ReviewRating,
  ReviewSummary,
  ReviewedCard,
} from '../../../core/api/models';
import { browserTimeZone } from '../../../core/time/time-zone';

/** Flashcards from the review service (`/api/review/**`). */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  /** Today's counts; also tells the service the browser's time zone (the daily new-card limit). */
  summary(): Observable<ReviewSummary> {
    const params = new HttpParams().set('timezone', browserTimeZone());
    return this.http.get<ReviewSummary>(`${this.base}/review/summary`, { params });
  }

  /** Due cards first, then new ones up to today's limit. */
  queue(limit = 20): Observable<ReviewCard[]> {
    const params = new HttpParams().set('limit', limit).set('timezone', browserTimeZone());
    return this.http.get<ReviewCard[]>(`${this.base}/review/queue`, { params });
  }

  /** Records a rating. `reviewId` makes a retried request count once. */
  rate(
    cardId: string,
    rating: ReviewRating,
    durationMs: number,
    reviewId: string,
  ): Observable<ReviewedCard> {
    return this.http.post<ReviewedCard>(
      `${this.base}/review/cards/${encodeURIComponent(cardId)}/review`,
      { rating, durationMs, reviewId },
    );
  }

  /** "Add to my review deck"; adding a word twice is harmless. */
  add(wordId: string, courseId: string): Observable<AddedCard> {
    return this.http.post<AddedCard>(`${this.base}/review/cards`, { wordId, courseId });
  }
}
