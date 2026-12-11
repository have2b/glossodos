import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import type { Greeting } from '../../../core/api/models';
import { localDate } from '../../../core/time/dates';
import { Mascot } from '../../../shared/ui/mascot/mascot';

/**
 * "Guten Morgen, Linh": the salutation in the course language (lesson content, so it isn't
 * translated), today's date in the UI language, and a line of motivation.
 */
@Component({
  imports: [Mascot],
  selector: 'app-greeting',
  host: { class: 'flex items-end gap-3' },
  template: `
    @let g = greeting();
    <app-mascot pose="conductor" [size]="56" class="shrink-0 max-sm:hidden" />
    <div class="min-w-0">
      <p class="label">{{ date() }}</p>
      <h2 class="mt-1 text-2xl leading-tight font-semibold tracking-[-0.02em] sm:text-[28px]">
        <span [attr.lang]="lang()">{{ g.salutation }}</span>
        @if (g.firstName) {
          <span>, {{ g.firstName }}</span>
        }
      </h2>
      <p class="mt-1 text-muted">
        @if (stations(); as stations) {
          <ng-container i18n="@@home.motivation.interchangeSoon">{stations, plural,
            =1 {Your next interchange is one stop away.}
            other {Your next interchange is {{ stations }} stops away.}
          }</ng-container>
        } @else {
          <ng-container i18n="@@home.motivation.keepStreak"
            >One lesson a day keeps your streak going.</ng-container
          >
        }
      </p>
    </div>
  `,
})
export class GreetingHeader {
  readonly greeting = input.required<Greeting>();
  /** Language of the salutation (the active course's). */
  readonly lang = input<string>('en');

  private readonly locale = inject(LOCALE_ID);

  protected readonly date = computed(() =>
    new Intl.DateTimeFormat(this.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(
      localDate(this.greeting().date),
    ),
  );

  protected readonly stations = computed(() => {
    const m = this.greeting().motivation;
    return m.kind === 'interchangeSoon' ? m.stations : 0;
  });
}
