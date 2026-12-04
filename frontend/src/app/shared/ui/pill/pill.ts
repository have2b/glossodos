import { Component, booleanAttribute, computed, input } from '@angular/core';

const tones = {
  neutral: 'border-line bg-soft text-muted',
  accent: 'border-accent-ink/20 bg-accent-soft text-accent-ink',
  good: 'border-good/25 bg-good-soft text-good',
  bad: 'border-bad/25 bg-bad-soft text-bad',
};

export type PillTone = keyof typeof tones;

/**
 * Small rounded label, e.g. a level, a status or a count. With `dot`, a status dot in the
 * pill's color comes first, like the status badges on a Render dashboard.
 *
 * <app-pill tone="good" dot>Passed</app-pill>
 */
@Component({
  selector: 'app-pill',
  template: `
    @if (dot()) {
      <span class="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true"></span>
    }
    <ng-content />
  `,
  host: { '[class]': 'classes()' },
})
export class Pill {
  readonly tone = input<PillTone>('neutral');
  readonly dot = input(false, { transform: booleanAttribute });

  protected readonly classes = computed(
    () =>
      `inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tones[this.tone()]}`,
  );
}
