import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { LucideBookA, LucideClock, LucideFlame, LucideTarget } from '@lucide/angular';
import type { ProgressData } from '../../../core/api/models';
import { localDate } from '../../../core/time/dates';
import { StatTile } from '../../../shared/ui/stat-tile/stat-tile';

/** "14 h 20 min", "45 min", "0 min". */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0
    ? $localize`:Time on the lines, hours and minutes@@progress.time.hm:${h}:h: h ${m}:m: min`
    : $localize`:Time on the lines, minutes@@progress.time.m:${m}:m: min`;
}

/** Streak, words, time and accuracy: four numbers across the top (2×2 on narrow screens). */
@Component({
  imports: [StatTile],
  selector: 'app-stat-tiles',
  host: { class: 'grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6' },
  template: `
    @let t = tiles();
    <app-stat-tile
      [icon]="icons.streak"
      i18n-label="@@progress.tile.streak"
      label="Streak"
      [value]="t.streak === null ? '–' : streakValue()"
      [caption]="t.bestStreak ? bestCaption() : undefined"
    />
    <app-stat-tile
      [icon]="icons.words"
      i18n-label="@@progress.tile.words"
      label="Words learned"
      [value]="t.words ?? '–'"
      [caption]="t.wordsThisWeek ? wordsCaption() : undefined"
      [up]="(t.wordsThisWeek ?? 0) > 0"
    />
    <app-stat-tile
      [icon]="icons.time"
      i18n-label="@@progress.tile.time"
      label="Time on the lines"
      [value]="t.seconds === null ? '–' : duration()"
      [caption]="since()"
    />
    <app-stat-tile
      [icon]="icons.accuracy"
      i18n-label="@@progress.tile.accuracy"
      label="Accuracy"
      [value]="t.accuracy === null ? '–' : percent(t.accuracy)"
      [caption]="accuracyCaption()"
      [up]="(t.accuracyChange ?? 0) > 0"
    />
  `,
})
export class StatTiles {
  readonly tiles = input.required<ProgressData['tiles']>();

  private readonly locale = inject(LOCALE_ID);
  protected readonly icons = {
    streak: LucideFlame,
    words: LucideBookA,
    time: LucideClock,
    accuracy: LucideTarget,
  };

  protected readonly streakValue = computed(() => {
    const days = this.tiles().streak ?? 0;
    return $localize`:Streak tile value@@progress.tile.streakValue:${days}:days: d`;
  });
  protected readonly bestCaption = computed(
    () => $localize`:@@progress.tile.best:Best: ${this.tiles().bestStreak}:days: d`,
  );
  protected readonly wordsCaption = computed(
    () => $localize`:@@progress.tile.wordsWeek:+${this.tiles().wordsThisWeek}:count: this week`,
  );
  protected readonly duration = computed(() => formatDuration(this.tiles().seconds ?? 0));
  protected readonly since = computed(() => {
    const since = this.tiles().since;
    if (!since) return undefined;
    const date = new Intl.DateTimeFormat(this.locale, { month: 'short', year: 'numeric' }).format(
      localDate(since),
    );
    return $localize`:@@progress.tile.since:Since ${date}:date:`;
  });
  protected readonly accuracyCaption = computed(() => {
    const change = this.tiles().accuracyChange;
    if (change === null || change === 0) return undefined;
    const points = new Intl.NumberFormat(this.locale, {
      maximumFractionDigits: 1,
      signDisplay: 'always',
    }).format(change);
    return $localize`:Accuracy change in percentage points@@progress.tile.accuracyChange:${points}:points: pts vs last month`;
  });

  protected percent(value: number): string {
    return new Intl.NumberFormat(this.locale, { maximumFractionDigits: 0 }).format(value) + '%';
  }
}
