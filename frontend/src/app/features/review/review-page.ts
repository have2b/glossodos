import { Component, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { LucideTriangleAlert } from '@lucide/angular';
import { catchError, of } from 'rxjs';
import type { ReviewRating } from '../../core/api/models';
import { SettingsStore } from '../../core/settings/settings.store';
import { PageTitleStrategy } from '../../core/title/page-title.strategy';
import { ShellDataService } from '../../layout/app-shell/shell-data.service';
import { Button } from '../../shared/ui/button/button';
import { ProgressBar } from '../../shared/ui/progress-bar/progress-bar';
import { LinesService } from '../lines/data/lines.service';
import { DoneCard } from './components/done-card';
import { Flashcard } from './components/flashcard';
import { RatingBar } from './components/rating-bar';
import { ReviewSummaryPanel } from './components/review-summary';
import { ReviewStore } from './review.store';

/**
 * Review: due flashcards one at a time, the four ratings, and today's counts beside them (below on
 * phones).
 *
 * Keys: Space or Enter turns the card, 1–4 rate it once turned.
 */
@Component({
  imports: [
    Button,
    DoneCard,
    Flashcard,
    LucideTriangleAlert,
    ProgressBar,
    RatingBar,
    ReviewSummaryPanel,
  ],
  providers: [ReviewStore],
  selector: 'app-review-page',
  host: {
    class: 'mx-auto grid max-w-260 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start',
    '(document:keydown)': 'onKey($event)',
  },
  template: `
    <h1 class="sr-only">{{ title() }}</h1>

    <section
      class="flex min-w-0 flex-col gap-4.5"
      i18n-aria-label="@@review.deck"
      aria-label="Deck"
    >
      @switch (store.phase()) {
        @case ('loading') {
          <div class="flex flex-col gap-4.5" role="status" aria-busy="true">
            <span class="sr-only" i18n="@@review.loading">Loading your cards…</span>
            <span class="h-1.5 w-full animate-pulse rounded-full bg-soft" aria-hidden="true"></span>
            <span class="h-80 animate-pulse rounded-2xl bg-soft" aria-hidden="true"></span>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-hidden="true">
              @for (i of [1, 2, 3, 4]; track i) {
                <span class="h-15 animate-pulse rounded-md bg-soft"></span>
              }
            </div>
          </div>
        }
        @case ('error') {
          <div
            class="rounded-lg bg-card p-5 shadow-card"
            role="alert"
            animate.enter="animate-rise-in"
          >
            <div class="flex items-start gap-3">
              <svg
                lucideTriangleAlert
                [size]="20"
                class="mt-0.5 shrink-0 text-accent-ink"
                aria-hidden="true"
              ></svg>
              <div>
                <p class="font-semibold" i18n="@@review.error">Your cards couldn't be loaded.</p>
                <button appButton type="button" class="mt-3" (click)="store.start()">
                  <ng-container i18n="@@review.retry">Try again</ng-container>
                </button>
              </div>
            </div>
          </div>
        }
        @case ('done') {
          <app-done-card
            [reviewed]="store.reviewed()"
            [movedOn]="store.movedOn()"
            [nextDueAt]="store.summary()?.nextDueAt ?? null"
          />
        }
        @default {
          @if (store.card(); as card) {
            <div class="flex flex-col gap-2">
              <div class="flex items-center justify-between gap-3 text-sm">
                <span class="font-semibold">{{ courseName(card.courseId) }}</span>
                <span class="meta" i18n="@@review.position"
                  >{{ store.position() }} / {{ store.total() }}</span
                >
              </div>
              <app-progress-bar
                [value]="progress()"
                i18n-label="@@review.progress"
                label="Cards reviewed"
              />
            </div>

            @for (key of [store.index()]; track key) {
              <app-flashcard
                animate.enter="animate-slide-in"
                [card]="card"
                [showIpa]="showIpa()"
                [flipped]="store.flipped()"
                (flip)="store.flip()"
              />
            }

            <app-rating-bar
              [intervals]="card.intervals"
              [disabled]="!store.flipped()"
              (rate)="rate($event)"
            />
            <p class="text-center text-xs text-muted max-sm:hidden" aria-hidden="true">
              <span class="kbd">Space</span>
              <ng-container i18n="@@review.keys"> to turn the card, </ng-container>
              <span class="kbd">1</span>–<span class="kbd">4</span>
              <ng-container i18n="@@review.keysRate"> to rate it</ng-container>
            </p>
          }
        }
      }

      <div aria-live="polite">
        @if (store.unsaved() > 0) {
          <p class="flex flex-wrap items-center gap-2 text-sm text-bad" role="alert">
            <ng-container i18n="@@review.unsaved">{store.unsaved(), plural,
              =1 {One rating wasn't saved.}
              other {{{store.unsaved()}} ratings weren't saved.}
            }</ng-container>
            <button appButton variant="ghost" type="button" (click)="store.retryUnsaved()">
              <ng-container i18n="@@review.unsavedRetry">Save again</ng-container>
            </button>
          </p>
        }
      </div>
    </section>

    @if (store.summary(); as summary) {
      <aside i18n-aria-label="@@review.summary" aria-label="Today's reviews">
        <app-review-summary [summary]="summary" />
      </aside>
    }
  `,
})
export class ReviewPage {
  protected readonly store = inject(ReviewStore);
  private readonly shell = inject(ShellDataService);
  protected readonly title = inject(PageTitleStrategy).pageTitle;
  protected readonly showIpa = inject(SettingsStore).showIpa;

  private readonly courses = toSignal(
    inject(LinesService)
      .courses()
      .pipe(catchError(() => of([]))),
    { initialValue: [] },
  );

  protected readonly progress = computed(() =>
    this.store.total() ? (this.store.index() / this.store.total()) * 100 : 0,
  );

  constructor() {
    void this.store.start();
    // The nav badge follows what is left.
    effect(() => {
      if (this.store.phase() === 'done') untracked(() => this.shell.refresh());
    });
  }

  /** "Deutsch A1" for a card's course. */
  protected courseName(courseId: string): string {
    const course = this.courses().find((c) => c.id === courseId);
    return course ? `${course.name} ${course.level}` : courseId.toUpperCase();
  }

  protected rate(rating: ReviewRating): void {
    this.store.rate(rating);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target instanceof Element ? event.target : null;
    // Typing somewhere, a dialog open, or another link or button in focus: leave keys alone.
    if (target?.closest('input, textarea, select, [contenteditable], dialog')) return;
    if (target?.closest('a, button') && !target.closest('app-rating-bar')) return;
    if (this.store.phase() !== 'reviewing') return;

    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      this.store.flip();
    } else if (['1', '2', '3', '4'].includes(event.key) && this.store.flipped()) {
      event.preventDefault();
      this.store.rate(Number(event.key) as ReviewRating);
    }
  }
}
