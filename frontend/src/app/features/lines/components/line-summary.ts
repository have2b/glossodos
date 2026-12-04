import { Component, computed, input } from '@angular/core';
import type { LineSummary as Summary } from '../../../core/api/models';

/** 11h 05m; a dash until time on the line is tracked (phase 5). */
export function formatTime(seconds: number | null): string {
  if (seconds === null) return '—';
  const hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  return $localize`:@@lines.summary.timeValue:${hours}:HOURS:h ${minutes}:MINUTES:m`;
}

// min-w-0 and wrapping labels: at 320px a tile is ~90px wide and German labels are long.
const tile = 'min-w-0 rounded-xl border border-line bg-card p-2.5 min-[360px]:p-3';
const value =
  'block font-display text-lg font-extrabold tracking-tight tabular-nums min-[360px]:text-[22px]';
const label = 'block text-xs leading-tight text-muted [overflow-wrap:anywhere]';

/** How far along the line the learner is: three tiles, a fourth (time) from 1024px. */
@Component({
  selector: 'app-line-summary',
  host: { class: 'grid grid-cols-3 gap-2 min-[360px]:gap-2.5 lg:grid-cols-4' },
  template: `
    <div [class]="tile">
      <b [class]="value">{{ summary().stationsDone }} / {{ summary().stations }}</b>
      <small [class]="label" i18n="@@lines.summary.stations">stations</small>
    </div>
    <div [class]="tile">
      <b [class]="value">{{ summary().interchangesPassed }} / {{ summary().interchanges }}</b>
      <small [class]="label" i18n="@@lines.summary.interchanges">interchanges</small>
    </div>
    <div [class]="tile">
      <b [class]="value">{{ summary().stopsToNextLevel }}</b>
      @if (summary().nextLevel; as level) {
        <small [class]="label" i18n="@@lines.summary.stopsTo">stops to {{ level }}</small>
      } @else {
        <small [class]="label" i18n="@@lines.summary.stopsToEnd">stops to the end</small>
      }
    </div>
    <div class="hidden lg:block" [class]="tile">
      <b [class]="value">{{ time() }}</b>
      <small [class]="label" i18n="@@lines.summary.time">on this line</small>
    </div>
  `,
})
export class LineSummary {
  readonly summary = input.required<Summary>();

  protected readonly time = computed(() => formatTime(this.summary().seconds));
  protected readonly tile = tile;
  protected readonly value = value;
  protected readonly label = label;
}
