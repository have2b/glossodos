import { Component, LOCALE_ID, computed, inject, input, model } from '@angular/core';
import type { ProgressData } from '../../../core/api/models';
import { localDate, todayIso, weekdays } from '../../../core/time/dates';
import { BarChart, type BarDatum } from '../../../shared/ui/bar-chart/bar-chart';
import { Card } from '../../../shared/ui/card/card';
import { Segmented, type SegmentedOption } from '../../../shared/ui/segmented/segmented';
import type { ProgressRange } from '../data/progress.service';

/** XP per day, this week or the last 30 days, each against the period before. */
@Component({
  imports: [BarChart, Card, Segmented],
  selector: 'app-xp-chart-card',
  host: { class: 'block' },
  template: `
    <app-card class="h-full" i18n-heading="@@progress.xp" heading="XP">
      <app-segmented
        card-action
        i18n-label="@@progress.xp.range"
        label="Period"
        [options]="ranges"
        [(value)]="range"
      />
      <p class="mb-3 flex items-baseline gap-2">
        <span class="text-2xl font-semibold tabular-nums">{{ total() }}</span>
        <span class="meta" i18n="@@progress.xp.total">XP</span>
        @if (change() !== 0) {
          <span class="meta" [class.text-good]="change() > 0" i18n="@@progress.xp.change"
            >{{ signed() }} vs the period before</span
          >
        }
      </p>
      <app-bar-chart
        [label]="chartLabel()"
        [data]="data()"
        [goal]="xp().goal"
        [today]="today()"
        [seriesLabel]="legend().series"
        [previousLabel]="legend().previous"
      />
    </app-card>
  `,
})
export class XpChartCard {
  readonly xp = input.required<NonNullable<ProgressData['xp']>>();
  readonly range = model<ProgressRange>('week');

  private readonly locale = inject(LOCALE_ID);

  protected readonly ranges: SegmentedOption<ProgressRange>[] = [
    { value: 'week', label: $localize`:@@progress.xp.week:Week` },
    { value: 'month', label: $localize`:@@progress.xp.month:Month` },
  ];

  protected readonly data = computed<BarDatum[]>(() => {
    const days = this.xp().days;
    const names =
      days.length <= 7
        ? weekdays(
            days.map((d) => d.date),
            this.locale,
          )
        : // A month: the day of the month every 5 days, so the labels don't crowd.
          days.map((d, i) => (i % 5 === 0 ? String(localDate(d.date).getDate()) : ''));
    return days.map((d, i) => ({ label: names[i], value: d.xp, previous: d.previous ?? 0 }));
  });

  protected readonly today = computed(() => {
    const i = this.xp().days.findIndex((d) => d.date === todayIso());
    return i < 0 ? undefined : i;
  });

  protected readonly legend = computed(() =>
    this.range() === 'month'
      ? {
          series: $localize`:@@progress.xp.series30:Last 30 days`,
          previous: $localize`:@@progress.xp.previous30:30 days before`,
        }
      : {
          series: $localize`:@@progress.xp.seriesWeek:This week`,
          previous: $localize`:@@progress.xp.previousWeek:Last week`,
        },
  );

  protected readonly total = computed(() => this.xp().days.reduce((s, d) => s + d.xp, 0));
  private readonly before = computed(() =>
    this.xp().days.reduce((s, d) => s + (d.previous ?? 0), 0),
  );
  protected readonly change = computed(() => this.total() - this.before());
  protected readonly signed = computed(() =>
    new Intl.NumberFormat(this.locale, { signDisplay: 'always' }).format(this.change()),
  );

  protected readonly chartLabel = computed(() =>
    this.range() === 'month'
      ? $localize`:@@progress.xp.chartMonth:XP per day over the last 30 days, with the 30 days before`
      : $localize`:@@progress.xp.chartWeek:XP per day this week, with last week`,
  );
}
