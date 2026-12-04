import { Component, computed, input } from '@angular/core';

// Flat, dashboard-style buttons (Render-like): one compact size, 8px corners, a hairline border
// on the outline ones, and a change of shade on hover instead of a lift.
const size = 'min-h-10 rounded-lg px-3.5 py-2 text-sm';
const outline = `border border-line bg-card ${size}`;

const variants = {
  /** The main action: high-contrast ink (near-black on light, near-white on dark). */
  primary: `bg-btn text-btn-ink hover:bg-btn/85 ${size}`,
  /** The one violet call to action on a page, e.g. "Continue lesson". */
  accent: `bg-accent text-on-accent hover:brightness-110 active:brightness-95 ${size}`,
  outline: `text-ink hover:border-line-strong hover:bg-soft ${outline}`,
  'danger-outline': `text-bad hover:border-bad/40 hover:bg-bad-soft ${outline}`,
  /** No box until hovered: toolbar and secondary actions. */
  ghost: `text-muted hover:bg-soft hover:text-ink ${size}`,
};

export type ButtonVariant = keyof typeof variants;

/**
 * Styles a native <button> or <a> instead of wrapping one, so type, disabled,
 * focus, aria-* and (click) keep their built-in behaviour.
 *
 * <button appButton type="submit">Sign in</button>
 * <a appButton variant="accent" routerLink="/practice">Continue lesson</a>
 * <button appButton variant="outline" type="button">Google</button>
 * <button appButton variant="danger-outline" type="button">Delete</button>
 * <button appButton variant="ghost" type="button">Skip</button>
 */
@Component({
  selector: 'button[appButton], a[appButton]',
  template: '<ng-content />',
  host: { '[class]': 'classes()' },
})
export class Button {
  readonly variant = input<ButtonVariant>('primary');

  protected readonly classes = computed(
    () =>
      `inline-flex items-center cursor-pointer justify-center gap-2 font-semibold transition duration-150 active:translate-y-px motion-reduce:transition-none motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0 ${variants[this.variant()]}`,
  );
}
