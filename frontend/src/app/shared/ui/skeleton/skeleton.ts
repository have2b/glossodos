import { Component, input } from '@angular/core';

const shapes = {
  /** A card or tile (radius 8). */
  card: 'rounded-lg',
  /** A panel or dialog (radius 12). */
  panel: 'rounded-xl',
  /** A hero card (radius 16). */
  hero: 'rounded-2xl',
  /** A line of text, a thin bar. */
  text: 'rounded-sm',
  /** A button or an input (radius 6). */
  control: 'rounded-md',
  /** An avatar, a ring, a dot. */
  round: 'rounded-full',
} as const;

export type SkeletonShape = keyof typeof shapes;

/**
 * A placeholder block that pulses while the real content loads (still under reduced motion).
 * Size it with classes; hidden from screen readers, so put one `role="status"` label around a
 * group of them.
 *
 * <div role="status" aria-busy="true">
 *   <span class="sr-only">Loading your day…</span>
 *   <app-skeleton shape="hero" class="h-60" />
 * </div>
 */
@Component({
  selector: 'app-skeleton',
  host: {
    'aria-hidden': 'true',
    class: 'block animate-pulse bg-soft',
    '[class]': 'radius()',
  },
  template: '',
})
export class Skeleton {
  readonly shape = input<SkeletonShape>('card');
  protected radius() {
    return shapes[this.shape()];
  }
}
