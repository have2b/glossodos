import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import type { IsoDate, XpDay } from '../../../core/api/models';
import { weekdays } from '../../../core/time/dates';
import { BarChart, type BarDatum } from '../../../shared/ui/bar-chart/bar-chart';
import { Card } from '../../../shared/ui/card/card';

/** XP per day this week, with the daily goal as a dashed line. */
@Component({
  imports: [BarChart, Card],
  selector: 'app-week-chart-card',
  host: { class: 'block' },
  template: `
    <app-card class="h-full" i18n-heading="@@home.week" heading="This week">
      <span card-action class="meta" i18n="@@home.week.total">{{ total() }} XP</span>
      <app-bar-chart
        i18n-label="@@home.week.chart"
        label="XP per day this week"
        [data]="data()"
        [goal]="goal() ?? undefined"
        [today]="today()"
        [height]="140"
      />
    </app-card>
  `,
})
export class WeekChartCard {
  readonly week = input.required<readonly XpDay[]>();
  readonly goal = input<number | null>(null);
  readonly date = input<IsoDate | null>(null);

  private readonly locale = inject(LOCALE_ID);

  protected readonly data = computed<BarDatum[]>(() => {
    const names = weekdays(
      this.week().map((d) => d.date),
      this.locale,
    );
    return this.week().map((d, i) => ({ label: names[i], value: d.xp }));
  });

  protected readonly today = computed(() => {
    const i = this.week().findIndex((d) => d.date === this.date());
    return i < 0 ? undefined : i;
  });

  protected readonly total = computed(() => this.week().reduce((sum, d) => sum + d.xp, 0));
}
