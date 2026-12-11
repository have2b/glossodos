import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ReviewCard, ReviewRating, ReviewSummary } from '../../core/api/models';
import { ReviewService } from './data/review.service';

/**
 * - `loading`: fetching the first cards
 * - `reviewing`: a card is showing
 * - `done`: nothing left to review now
 * - `error`: the queue couldn't be loaded
 */
export type ReviewPhase = 'loading' | 'reviewing' | 'done' | 'error';

/** A rating waiting to reach the server. */
interface PendingRating {
  cardId: string;
  rating: ReviewRating;
  durationMs: number;
  reviewId: string;
  attempts: number;
}

/** Load more cards when this few are left. */
const REFILL_BELOW = 3;
const MAX_ATTEMPTS = 4;

/**
 * One review session as a signal store. Provided by the Review page.
 *
 * Ratings move on immediately and are sent in the background (with a client review id, so a retry
 * counts once). "Again" puts the card back at the end of this session; the queue refills itself
 * when it runs low.
 */
@Injectable()
export class ReviewStore {
  private readonly api = inject(ReviewService);

  readonly phase = signal<ReviewPhase>('loading');
  readonly cards = signal<ReviewCard[]>([]);
  readonly index = signal(0);
  readonly flipped = signal(false);
  readonly summary = signal<ReviewSummary | null>(null);
  /** Ratings given this session. */
  readonly reviewed = signal(0);
  /** Ratings of Good or Easy: cards that moved further along. */
  readonly movedOn = signal(0);
  /** Ratings that couldn't be saved after retries. */
  readonly unsaved = signal(0);

  readonly card = computed(() => this.cards()[this.index()] ?? null);
  /** Position in the deck, counting cards still to come. */
  readonly position = computed(() => Math.min(this.index() + 1, this.cards().length));
  readonly total = computed(() => this.cards().length);

  private shownAt = 0;
  private pending: PendingRating[] = [];
  private sending = false;
  private exhausted = false;
  private refilling = false;
  /** Cards rated this session; a refill never brings them back (their rating may still be in flight). */
  private readonly rated = new Set<string>();

  /** Loads the first cards and today's counts. */
  async start(): Promise<void> {
    this.phase.set('loading');
    this.index.set(0);
    this.flipped.set(false);
    this.exhausted = false;
    this.rated.clear();
    this.loadSummary();
    try {
      const cards = await firstValueFrom(this.api.queue());
      this.cards.set(cards);
      this.exhausted = cards.length === 0;
      this.show();
    } catch {
      this.phase.set('error');
    }
  }

  /** Turns the card over (Space / Enter / click). */
  flip(): void {
    if (this.phase() === 'reviewing') this.flipped.update((f) => !f);
  }

  /** Rates the open card; only once it has been turned over. */
  rate(rating: ReviewRating): void {
    const card = this.card();
    if (!card || this.phase() !== 'reviewing' || !this.flipped()) return;

    this.pending.push({
      cardId: card.id,
      rating,
      durationMs: Math.max(0, Math.round(performance.now() - this.shownAt)),
      reviewId: crypto.randomUUID(),
      attempts: 0,
    });
    this.rated.add(card.id);
    this.reviewed.update((n) => n + 1);
    if (rating >= 3) this.movedOn.update((n) => n + 1);
    // "Again": the card comes back later in this session, after its short step.
    if (rating === 1) this.cards.update((cards) => [...cards, { ...card, state: 'learning' }]);

    this.index.update((i) => i + 1);
    this.flipped.set(false);
    void this.flush();
    void this.refillIfLow();
    this.show();
  }

  /** Sends what couldn't be saved yet once more. */
  retryUnsaved(): void {
    for (const p of this.pending) p.attempts = 0;
    this.unsaved.set(0);
    void this.flush();
  }

  private show(): void {
    if (this.card()) {
      this.phase.set('reviewing');
      this.shownAt = performance.now();
    } else if (this.refilling) {
      this.phase.set('loading');
    } else {
      this.phase.set('done');
      // Counts for the done card, once the last ratings are in.
      void this.flush().then(() => this.loadSummary());
    }
  }

  private async refillIfLow(): Promise<void> {
    const left = this.cards().length - this.index();
    if (this.exhausted || this.refilling || left >= REFILL_BELOW) return;
    this.refilling = true;
    try {
      const fresh = await firstValueFrom(this.api.queue());
      const queued = new Set(
        this.cards()
          .slice(this.index())
          .map((c) => c.id),
      );
      const added = fresh.filter((c) => !queued.has(c.id) && !this.rated.has(c.id));
      if (added.length === 0) this.exhausted = true;
      else this.cards.update((cards) => [...cards, ...added]);
    } catch {
      // The cards already queued still work; try again after the next rating.
    } finally {
      this.refilling = false;
      if (this.phase() !== 'reviewing') this.show();
    }
  }

  /** Sends pending ratings in order, retrying each a few times with a growing delay. */
  private async flush(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.pending.length > 0) {
        const next = this.pending[0];
        if (next.attempts >= MAX_ATTEMPTS) break;
        try {
          await firstValueFrom(
            this.api.rate(next.cardId, next.rating, next.durationMs, next.reviewId),
          );
          this.pending.shift();
        } catch {
          next.attempts++;
          if (next.attempts >= MAX_ATTEMPTS) {
            this.unsaved.set(this.pending.length);
            break;
          }
          await delay(500 * 2 ** next.attempts);
        }
      }
    } finally {
      this.sending = false;
    }
  }

  private loadSummary(): void {
    this.api.summary().subscribe({
      next: (s) => this.summary.set(s),
      error: () => undefined,
    });
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
