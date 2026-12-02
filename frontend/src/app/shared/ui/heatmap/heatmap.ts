import { Component, input } from '@angular/core';

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

/** Cell colors from no activity (0) to most (4): pale grey, then accent at 30% / 60% / 100%, then dark orange. */
const LEVELS: readonly string[] = [
  'bg-soft',
  'bg-[color-mix(in_srgb,var(--color-accent)_30%,var(--soft))]',
  'bg-[color-mix(in_srgb,var(--color-accent)_60%,var(--soft))]',
  'bg-accent',
  'bg-secondary',
];

/**
 * Activity per day as a grid of small squares: one column per week, one row per weekday,
 * filled top to bottom, oldest first. Scrolls sideways when wider than its container.
 * The grid is one image for screen readers, described by `label`.
 *
 * <app-heatmap label="Daily activity over the last 26 weeks" [levels]="days" />
 */
@Component({
  selector: 'app-heatmap',
  host: { class: 'block' },
  template: `
    <div class="overflow-x-auto">
      <div
        role="img"
        [attr.aria-label]="label()"
        class="grid w-max auto-cols-[13px] grid-flow-col grid-rows-[repeat(7,13px)] gap-0.75"
      >
        @for (level of levels(); track $index) {
          <i class="rounded-[3px]" [class]="colors[level] ?? colors[0]"></i>
        }
      </div>
    </div>
    <div
      class="mt-2.5 flex items-center justify-end gap-1 text-[11px] text-muted"
      aria-hidden="true"
    >
      <span i18n="Heatmap legend, low end@@heatmap.less">Less</span>
      @for (color of colors; track $index) {
        <i class="inline-block size-2.75 rounded-[3px]" [class]="color"></i>
      }
      <span i18n="Heatmap legend, high end@@heatmap.more">More</span>
    </div>
  `,
})
export class Heatmap {
  /** One level (0–4) per day, oldest first; 7 days fill one column. */
  readonly levels = input.required<readonly HeatLevel[]>();
  readonly label = input.required<string>();

  protected readonly colors = LEVELS;
}
