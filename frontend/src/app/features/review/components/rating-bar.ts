import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import type { ReviewRating } from '../../../core/api/models';
import { formatInterval } from '../interval';

interface RatingButton {
  rating: ReviewRating;
  label: string;
  edge: string;
}

const BUTTONS: RatingButton[] = [
  { rating: 1, label: $localize`:@@review.again:Again`, edge: 'border-t-bad' },
  { rating: 2, label: $localize`:@@review.hard:Hard`, edge: 'border-t-warn' },
  { rating: 3, label: $localize`:@@review.good:Good`, edge: 'border-t-good' },
  { rating: 4, label: $localize`:@@review.easy:Easy`, edge: 'border-t-accent' },
];

/**
 * Again / Hard / Good / Easy, each with when the card would come back and its key (1–4). Off
 * until the card has been turned over.
 */
@Component({
  selector: 'app-rating-bar',
  host: { class: 'grid grid-cols-2 gap-2 sm:grid-cols-4' },
  template: `
    @for (b of buttons(); track b.rating) {
      <button
        type="button"
        class="flex min-h-15 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border-t-2 bg-card px-2 py-2 shadow-card transition-[background-color,scale,opacity] duration-150 hover:enabled:bg-card-hover active:enabled:scale-97 disabled:cursor-default disabled:opacity-45"
        [class]="b.edge"
        [disabled]="disabled()"
        [attr.aria-keyshortcuts]="b.rating"
        (click)="rate.emit(b.rating)"
      >
        <span class="flex items-center gap-1.5 text-sm font-semibold">
          <span class="kbd max-sm:hidden" aria-hidden="true">{{ b.rating }}</span>
          {{ b.label }}
        </span>
        <span class="meta">{{ b.interval }}</span>
      </button>
    }
  `,
})
export class RatingBar {
  private readonly locale = inject(LOCALE_ID);

  /** Seconds until the card comes back, per rating. */
  readonly intervals = input.required<Record<ReviewRating, number>>();
  readonly disabled = input(false);
  readonly rate = output<ReviewRating>();

  protected readonly buttons = computed(() =>
    BUTTONS.map((b) => ({
      ...b,
      interval: formatInterval(this.intervals()[b.rating], this.locale),
    })),
  );
}
