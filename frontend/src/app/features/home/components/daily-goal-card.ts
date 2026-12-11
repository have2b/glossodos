import {
  Component,
  LOCALE_ID,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { DailyGoal, IsoDate, WeekDay } from '../../../core/api/models';
import { weekdays } from '../../../core/time/dates';
import { Card } from '../../../shared/ui/card/card';
import { Mascot } from '../../../shared/ui/mascot/mascot';
import { Ring } from '../../../shared/ui/ring/ring';
import { Sfx } from '../../../shared/ui/sfx/sfx';

/** Where the day the goal was last celebrated is kept, so the moment shows once a day. */
export const CELEBRATED_KEY = 'glossodos.goal-celebrated';

const dot: Record<WeekDay['state'], string> = {
  done: 'bg-progress text-ink',
  today: 'bg-card text-ink ring-2 ring-progress',
  future: 'bg-soft text-faint',
  missed: 'bg-soft text-muted line-through',
};

/**
 * Today's XP against the daily goal, and the week as dots. The first time the goal is reached on
 * a day, Bao cheers: Home's one comic moment.
 */
@Component({
  imports: [Card, Mascot, Ring, Sfx],
  selector: 'app-daily-goal-card',
  host: { class: 'block' },
  template: `
    @let g = goal();
    <app-card class="h-full" i18n-heading="@@home.goal" heading="Daily goal">
      <div class="flex items-center gap-4">
        <app-ring
          tone="progress"
          [value]="g.xp"
          [max]="g.target"
          i18n-label="@@home.goal.ring"
          label="{{ g.xp }} of {{ g.target }} XP today"
        >
          {{ g.xp }}<small>/ {{ g.target }} XP</small>
        </app-ring>
        <div class="min-w-0">
          @if (celebrate()) {
            <div
              class="halftone relative -my-1 flex items-center gap-1 rounded-lg bg-progress/15 pr-2"
            >
              <app-mascot pose="cheering" [size]="56" pop />
              <app-sfx tone="progress" [tilt]="-6" i18n="@@home.goal.sfx">GOAL!</app-sfx>
            </div>
          }
          <p class="mt-1 font-semibold">
            @if (reached()) {
              <ng-container i18n="@@home.goal.reached"
                >Goal reached. See you tomorrow!</ng-container
              >
            } @else {
              <ng-container i18n="@@home.goal.toGo"
                >{{ g.target - g.xp }} XP to go today</ng-container
              >
            }
          </p>
        </div>
      </div>

      <ol
        class="mt-4 grid grid-cols-7 gap-1.5"
        i18n-aria-label="@@home.goal.week"
        aria-label="This week"
      >
        @for (day of g.week; track day.date; let i = $index) {
          <li class="flex flex-col items-center gap-1">
            <span
              class="grid size-7 place-items-center rounded-full text-[11px] font-semibold"
              [class]="dotClass(day.state)"
              [attr.aria-current]="day.state === 'today' ? 'date' : null"
              [attr.title]="stateLabel(day.state)"
              >{{ narrow()[i] }}</span
            >
            <span class="sr-only">{{ long()[i] }}: {{ stateLabel(day.state) }}</span>
          </li>
        }
      </ol>
    </app-card>
  `,
})
export class DailyGoalCard {
  readonly goal = input.required<DailyGoal>();
  /** Today, in the learner's time zone. */
  readonly today = input.required<IsoDate>();

  private readonly locale = inject(LOCALE_ID);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly reached = computed(() => this.goal().xp >= this.goal().target);
  protected readonly celebrate = signal(false);
  protected readonly narrow = computed(() =>
    weekdays(
      this.goal().week.map((d) => d.date),
      this.locale,
      'narrow',
    ),
  );
  protected readonly long = computed(() =>
    weekdays(
      this.goal().week.map((d) => d.date),
      this.locale,
    ),
  );

  constructor() {
    effect(() => {
      if (!this.reached() || !this.browser) return;
      const today = this.today();
      untracked(() => {
        if (localStorage.getItem(CELEBRATED_KEY) === today) return;
        localStorage.setItem(CELEBRATED_KEY, today);
        this.celebrate.set(true);
      });
    });
  }

  protected dotClass(state: WeekDay['state']): string {
    return dot[state];
  }

  protected stateLabel(state: WeekDay['state']): string {
    switch (state) {
      case 'done':
        return $localize`:@@home.goal.day.done:goal reached`;
      case 'today':
        return $localize`:@@home.goal.day.today:today`;
      case 'missed':
        return $localize`:@@home.goal.day.missed:missed`;
      default:
        return $localize`:@@home.goal.day.future:still to come`;
    }
  }
}
