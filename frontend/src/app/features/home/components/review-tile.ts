import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ReviewDue } from '../../../core/api/models';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';

/** Cards due today, drawn as a small stack, with a way into Review. */
@Component({
  imports: [Button, Card, RouterLink],
  selector: 'app-review-tile',
  host: { class: 'block' },
  template: `
    @let r = review();
    <app-card class="h-full" i18n-heading="@@home.review" heading="Review">
      <div class="flex items-center gap-4">
        <div class="relative h-16 w-13 shrink-0" aria-hidden="true">
          @if (r.due > 0) {
            <span
              class="absolute inset-0 translate-x-2 -translate-y-1 rotate-6 rounded-md bg-soft"
            ></span>
            <span class="absolute inset-0 translate-x-1 rotate-3 rounded-md bg-soft"></span>
          }
          <span
            class="absolute inset-0 grid place-items-center rounded-md bg-card text-xl font-semibold tabular-nums shadow-card"
            >{{ r.due }}</span
          >
        </div>
        <div class="min-w-0">
          @if (r.due > 0) {
            <p class="font-semibold">
              <ng-container i18n="@@home.review.due">{r.due, plural,
                =1 {1 card due}
                other {{{ r.due }} cards due}
              }</ng-container>
            </p>
            <p class="meta mt-0.5" i18n="@@home.review.split">
              {{ r.review }} review · {{ r.new }} new · ~{{ r.minutes }} min
            </p>
          } @else {
            <p class="font-semibold" i18n="@@home.review.none">All caught up</p>
            <p class="mt-0.5 text-sm text-muted" i18n="@@home.review.noneHint">
              New cards come with your next lesson.
            </p>
          }
        </div>
      </div>
      @if (r.due > 0) {
        <a appButton routerLink="/review" class="mt-4 w-full">
          <ng-container i18n="@@home.review.start">Start review</ng-container>
        </a>
      }
    </app-card>
  `,
})
export class ReviewTile {
  readonly review = input.required<ReviewDue>();
}
