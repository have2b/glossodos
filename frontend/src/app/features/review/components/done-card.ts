import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '../../../shared/ui/button/button';
import { Mascot } from '../../../shared/ui/mascot/mascot';
import { Sfx } from '../../../shared/ui/sfx/sfx';

/**
 * Nothing left to review: a comic moment with Bao asleep on a halftone background, how many cards
 * moved further, and when the next one is due.
 */
@Component({
  imports: [Button, Mascot, RouterLink, Sfx],
  selector: 'app-done-card',
  host: { class: 'flex flex-col items-center gap-3 py-4 text-center' },
  template: `
    <div
      class="halftone relative grid w-full max-w-110 place-items-center rounded-2xl bg-accent-soft pt-4 pb-1"
    >
      <app-mascot pose="sleeping" [size]="140" pop />
      <app-sfx class="absolute top-4 right-5 [animation-delay:180ms]" tone="accent" [tilt]="-6"
        >ZZZ…</app-sfx
      >
    </div>
    <div class="stagger flex flex-col items-center gap-2">
      <p class="display text-[40px] sm:text-5xl" i18n="@@review.done.title">All caught up</p>
      <p class="max-w-100 text-muted">
        @if (reviewed() > 0) {
          <ng-container i18n="@@review.done.moved">{movedOn(), plural,
            =0 {No card moved further this time.}
            =1 {One card moved further down the line.}
            other {{{movedOn()}} cards moved further down the line.}
          }</ng-container>
        } @else {
          <ng-container i18n="@@review.done.nothing">No cards are due right now.</ng-container>
        }
      </p>
      @if (next(); as next) {
        <p class="meta" i18n="@@review.done.next">Next review: {{ next }}</p>
      }
      <div class="mt-2 flex flex-wrap justify-center gap-2.5">
        <a appButton variant="secondary" routerLink="/lines">
          <ng-container i18n="@@review.done.lines">Learn new words</ng-container>
        </a>
        <a appButton variant="press" routerLink="/home">
          <ng-container i18n="@@review.done.home">Back to Home</ng-container>
        </a>
      </div>
    </div>
  `,
})
export class DoneCard {
  private readonly locale = inject(LOCALE_ID);

  readonly reviewed = input(0);
  readonly movedOn = input(0);
  readonly nextDueAt = input<string | null>(null);

  /** "today, 14:30" style: weekday and time in the UI language. */
  protected readonly next = computed(() => {
    const at = this.nextDueAt();
    if (!at) return null;
    return new Intl.DateTimeFormat(this.locale, {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(at));
  });
}
