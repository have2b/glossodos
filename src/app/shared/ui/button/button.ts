import { Component, computed, input } from '@angular/core';

// No horizontal padding on purpose: the auth page puts three of these in a narrow grid.
// Add `class="px-4"` where an outline button stands on its own.
const outline = 'rounded-lg border border-line bg-card py-2.5 text-sm hover:bg-soft';

const variants = {
  primary: 'bg-btn text-btn-ink rounded-xl px-5 py-3.5 hover:opacity-90',
  accent: 'bg-accent text-white rounded-xl px-5 py-3.5 hover:opacity-90',
  outline: `text-ink ${outline}`,
  'danger-outline': `text-bad ${outline}`,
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
      `inline-flex items-center cursor-pointer justify-center gap-2 font-semibold transition active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0 ${variants[this.variant()]}`,
  );
}
