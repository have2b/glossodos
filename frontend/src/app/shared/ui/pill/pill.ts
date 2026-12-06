import { Component, booleanAttribute, computed, input } from '@angular/core';

const tones = {
  neutral: 'bg-soft text-muted',
  accent: 'bg-accent-soft text-accent-ink',
  good: 'bg-good-soft text-good',
  bad: 'bg-bad-soft text-bad',
  warn: 'bg-[color-mix(in_oklch,var(--warn)_24%,transparent)] text-warn-ink',
  /** Streaks. */
  attention: 'bg-attention-soft text-attention-ink',
  /** XP and goals. */
  progress: 'bg-progress-soft text-progress-ink',
  /** Tickets and passed exams. */
  complete: 'bg-complete-soft text-complete',
};

export type PillTone = keyof typeof tones;

/**
 * Small badge (20px, 4px corners), e.g. a level, a status or a count. With `dot`, a status dot
 * in the badge's color comes first.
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
      `inline-flex min-h-5 items-center gap-1.5 rounded-sm px-1.5 text-xs font-medium whitespace-nowrap ${tones[this.tone()]}`,
  );
}
