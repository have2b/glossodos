import { Component, computed, input } from '@angular/core';

const colors = {
  accent: 'bg-accent',
  /** XP and goals. */
  progress: 'bg-progress',
  ink: 'bg-ink',
  orange: 'bg-orange-line',
  blue: 'bg-blue-line',
};

export type ProgressBarColor = keyof typeof colors;

/**
 * Thin rounded bar filled to `value` percent (0–100; values outside are clamped).
 *
 * <app-progress-bar [value]="60" color="orange" label="Deutsch A1" />
 */
@Component({
  selector: 'app-progress-bar',
  host: {
    role: 'progressbar',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    '[attr.aria-valuenow]': 'percent()',
    '[attr.aria-label]': 'label() || null',
    class: 'block h-1.5 overflow-hidden rounded-full bg-soft',
  },
  template: `<span
    class="block h-full rounded-[inherit] transition-[width] duration-300 motion-reduce:transition-none"
    [class]="fillColor()"
    [style.width.%]="percent()"
  ></span>`,
})
export class ProgressBar {
  readonly value = input.required<number>();
  readonly color = input<ProgressBarColor>('accent');
  /** What the bar measures, for screen readers. Leave out when a visible label is next to it. */
  readonly label = input<string>();

  protected readonly percent = computed(() => Math.round(Math.min(100, Math.max(0, this.value()))));
  protected readonly fillColor = computed(() => colors[this.color()]);
}
