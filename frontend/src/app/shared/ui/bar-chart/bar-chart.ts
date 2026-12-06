import { Component, computed, input } from '@angular/core';

export interface BarDatum {
  /** Axis label, e.g. "Mon". */
  label: string;
  value: number;
  /** Same day in the comparison series (e.g. last week), drawn as a wide pale bar behind. */
  previous?: number;
}

/** Drawing width; the SVG scales to its container, so this only sets proportions. */
const WIDTH = 420;
const TOP = 18;
const AXIS = 30;
/** Space under the bars for the day labels. */
const FOOT = 24;

/**
 * Bars per day on a 0 / half / top grid, with an optional dashed goal line and an optional
 * comparison series. The "today" bar is orange and its label reads "Today".
 * The chart is one image for screen readers, described by `label`; give the numbers
 * in text nearby if they matter.
 *
 * <app-bar-chart label="XP per day this week" [data]="week" [goal]="50" [today]="1" />
 */
@Component({
  selector: 'app-bar-chart',
  host: { class: 'block' },
  template: `
    <svg
      class="block h-auto w-full overflow-visible text-[11px]"
      [attr.viewBox]="'0 0 ' + width + ' ' + height()"
      role="img"
      [attr.aria-label]="label()"
    >
      @for (tick of chart().ticks; track tick.value) {
        <line
          [attr.x1]="axis"
          [attr.x2]="width"
          [attr.y1]="tick.y"
          [attr.y2]="tick.y"
          class="stroke-soft"
        />
        <text [attr.x]="axis - 8" [attr.y]="tick.y + 4" text-anchor="end" class="fill-muted">
          {{ tick.value }}
        </text>
      }

      @if (chart().goal; as goal) {
        <line
          [attr.x1]="axis"
          [attr.x2]="width"
          [attr.y1]="goal.y"
          [attr.y2]="goal.y"
          stroke-dasharray="4 4"
          class="stroke-progress"
        />
        <text
          [attr.x]="width"
          [attr.y]="goal.y - 6"
          text-anchor="end"
          class="fill-progress-ink font-semibold"
        >
          {{ goal.text }}
        </text>
      }

      @for (bar of chart().bars; track $index) {
        @if (bar.previous; as previous) {
          <rect
            [attr.x]="bar.x"
            [attr.y]="previous.y"
            [attr.width]="bar.width"
            [attr.height]="previous.height"
            rx="3"
            class="fill-soft"
          />
        }
        @if (bar.current; as current) {
          <rect
            [attr.x]="current.x"
            [attr.y]="current.y"
            [attr.width]="current.width"
            [attr.height]="current.height"
            rx="3"
            [class]="
              bar.today ? 'fill-accent' : 'fill-[color-mix(in_oklch,var(--accent)_35%,var(--card))]'
            "
          />
          <text
            [attr.x]="bar.center"
            [attr.y]="current.y - 6"
            text-anchor="middle"
            class="fill-ink font-semibold tabular-nums"
          >
            {{ current.value }}
          </text>
        }
        <text
          [attr.x]="bar.center"
          [attr.y]="height() - 6"
          text-anchor="middle"
          [class]="bar.today ? 'fill-ink font-semibold' : 'fill-muted'"
        >
          {{ bar.label }}
        </text>
      }
    </svg>

    @if (chart().compare && (seriesLabel() || previousLabel())) {
      <div class="mt-2.5 flex items-center gap-3.5 text-[11px] text-muted" aria-hidden="true">
        <span class="inline-flex items-center gap-1.25">
          <i
            class="inline-block size-2.75 rounded-xs bg-[color-mix(in_oklch,var(--accent)_35%,var(--card))]"
          ></i
          >{{ seriesLabel() }}
        </span>
        <span class="inline-flex items-center gap-1.25">
          <i class="inline-block size-2.75 rounded-xs bg-soft"></i>{{ previousLabel() }}
        </span>
      </div>
    }
  `,
})
export class BarChart {
  readonly data = input.required<readonly BarDatum[]>();
  /** Describes the chart for screen readers. */
  readonly label = input.required<string>();
  /** Draws a dashed orange line at this value. */
  readonly goal = input<number>();
  /** Index of today's bar: drawn orange, labelled "Today". */
  readonly today = input<number>();
  /** Top of the scale. Leave out to round the largest value up to a multiple of 20. */
  readonly max = input<number>();
  /** Total drawing height, including the day labels. */
  readonly height = input(150);
  /** Legend names, shown when any datum has `previous`. */
  readonly seriesLabel = input<string>();
  readonly previousLabel = input<string>();

  protected readonly width = WIDTH;
  protected readonly axis = AXIS;

  protected readonly chart = computed(() => {
    const data = this.data();
    const height = this.height();
    const goal = this.goal();
    const today = this.today();
    const bottom = height - FOOT;

    const largest = Math.max(goal ?? 0, ...data.map((d) => Math.max(d.value, d.previous ?? 0)));
    // Top is a multiple of 20 so the middle gridline is a round number too.
    const top = this.max() ?? Math.max(20, Math.ceil(largest / 20) * 20);
    const y = (v: number) => bottom - (Math.min(v, top) / top) * (bottom - TOP);

    const slot = (WIDTH - AXIS) / Math.max(1, data.length);
    const compare = data.some((d) => d.previous != null);

    const bars = data.map((d, i) => {
      const x = AXIS + i * slot + slot * 0.22;
      const width = slot * 0.56;
      const isToday = i === today;
      return {
        x,
        width,
        center: x + width / 2,
        today: isToday,
        label: isToday
          ? $localize`:Label under today's bar in a chart@@barChart.today:Today`
          : d.label,
        previous:
          d.previous != null && d.previous > 0
            ? { y: y(d.previous), height: bottom - y(d.previous) }
            : null,
        // With a comparison bar behind, the current bar is narrower and centered on it.
        current:
          d.value > 0
            ? {
                value: d.value,
                x: compare ? x + width * 0.18 : x,
                width: compare ? width * 0.64 : width,
                y: y(d.value),
                height: bottom - y(d.value),
              }
            : null,
      };
    });

    return {
      ticks: [0, top / 2, top].map((value) => ({ value, y: y(value) })),
      goal:
        goal != null
          ? {
              y: y(goal),
              text: $localize`:Dashed goal line in a chart@@barChart.goal:Goal ${goal}:goal:`,
            }
          : null,
      bars,
      compare,
    };
  });
}
