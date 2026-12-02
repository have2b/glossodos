import { Component, computed, input } from '@angular/core';

const tones = {
  neutral: 'bg-soft text-muted',
  orange: 'bg-orange-soft text-orange-ink',
  good: 'bg-good-soft text-good',
};

export type PillTone = keyof typeof tones;

/**
 * Small rounded label, e.g. a level, a status or a count.
 *
 * <app-pill tone="good">Passed</app-pill>
 */
@Component({
  selector: 'app-pill',
  template: '<ng-content />',
  host: { '[class]': 'classes()' },
})
export class Pill {
  readonly tone = input<PillTone>('neutral');

  protected readonly classes = computed(
    () =>
      `inline-flex items-center gap-1.25 rounded-full px-2.25 py-0.75 text-xs font-semibold whitespace-nowrap ${tones[this.tone()]}`,
  );
}
