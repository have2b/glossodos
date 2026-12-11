import { Component, computed, input } from '@angular/core';

/** Circle radius in the 36×36 viewBox; 4px stroke keeps it inside the box. */
const RADIUS = 15.5;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Circular progress, filled clockwise from 12 o'clock, with projected content in the middle.
 * The whole ring is one image for screen readers, described by `label`.
 *
 * <app-ring [value]="30" [max]="50" tone="progress" label="30 of 50 XP">
 *   30<small>/ 50 XP</small>
 * </app-ring>
 */
@Component({
  selector: 'app-ring',
  host: {
    role: 'img',
    '[attr.aria-label]': 'label()',
    class: 'relative block size-23 flex-none',
  },
  template: `
    <svg viewBox="0 0 36 36" class="size-full -rotate-90" aria-hidden="true">
      <circle cx="18" cy="18" [attr.r]="radius" fill="none" stroke-width="4" class="stroke-soft" />
      <circle
        cx="18"
        cy="18"
        [attr.r]="radius"
        fill="none"
        stroke-width="4"
        stroke-linecap="round"
        class="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
        [class]="tone() === 'progress' ? 'stroke-progress' : 'stroke-accent'"
        [attr.stroke-dasharray]="circumference"
        [attr.stroke-dashoffset]="dashOffset()"
        [attr.visibility]="fraction() === 0 ? 'hidden' : null"
      />
    </svg>
    <span
      class="absolute inset-0 grid place-content-center text-center text-[22px] leading-none font-semibold tabular-nums [&_small]:mt-0.5 [&_small]:block [&_small]:font-sans [&_small]:text-[10px] [&_small]:font-semibold [&_small]:text-muted"
    >
      <ng-content />
    </span>
  `,
})
export class Ring {
  readonly value = input.required<number>();
  readonly max = input(100);
  readonly label = input.required<string>();
  /** `progress` (yellow) for XP and goals, `accent` (blue) for everything else. */
  readonly tone = input<'accent' | 'progress'>('accent');

  protected readonly radius = RADIUS;
  protected readonly circumference = CIRCUMFERENCE;

  /** 0–1, clamped. */
  protected readonly fraction = computed(() => {
    const max = this.max();
    return max > 0 ? Math.min(1, Math.max(0, this.value() / max)) : 0;
  });
  protected readonly dashOffset = computed(() => CIRCUMFERENCE * (1 - this.fraction()));
}
