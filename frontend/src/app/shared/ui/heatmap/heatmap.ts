import { Component, computed, input } from '@angular/core';

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

/** Cell colors from no activity (0) to most (4): a faint fill, then blue at 25% / 55% / 100%, then deep blue. */
const LEVELS: readonly string[] = [
  'bg-soft',
  'bg-[color-mix(in_oklch,var(--accent)_25%,var(--card))]',
  'bg-[color-mix(in_oklch,var(--accent)_55%,var(--card))]',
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
    <!--
      Columns share the card's width (square cells, ~11–20px) and scroll sideways when it is too
      narrow. Inline-size containment keeps the grid's minimum width from widening the page.
    -->
    <div class="[contain:inline-size]" [style.max-width.px]="columns() * 23">
      <div class="overflow-x-auto">
        <div
          role="img"
          [attr.aria-label]="label()"
          class="grid grid-flow-col grid-rows-7 gap-0.75"
          [style.grid-template-columns]="'repeat(' + columns() + ', minmax(0, 1fr))'"
          [style.min-width.px]="columns() * 14"
        >
          @for (level of levels(); track $index) {
            <i class="aspect-square rounded-xs" [class]="colors[level] ?? colors[0]"></i>
          }
        </div>
      </div>
      <div
        class="mt-2.5 flex items-center justify-end gap-1 text-[11px] text-muted"
        aria-hidden="true"
      >
        <span i18n="Heatmap legend, low end@@heatmap.less">Less</span>
        @for (color of colors; track $index) {
          <i class="inline-block size-2.75 rounded-xs" [class]="color"></i>
        }
        <span i18n="Heatmap legend, high end@@heatmap.more">More</span>
      </div>
    </div>
  `,
})
export class Heatmap {
  /** One level (0–4) per day, oldest first; 7 days fill one column. */
  readonly levels = input.required<readonly HeatLevel[]>();
  readonly label = input.required<string>();

  protected readonly colors = LEVELS;
  /** One column per week. */
  protected readonly columns = computed(() => Math.max(1, Math.ceil(this.levels().length / 7)));
}
