import { Component, computed, input } from '@angular/core';

// Flat, dashboard-style buttons: 8px corners, a hairline border on the outline ones,
// and a slight darkening on hover instead of a lift.
const outline =
  'min-h-10 rounded-lg border border-line bg-card px-4 py-2 text-sm hover:border-line-strong hover:bg-soft';
const solid = 'min-h-11 rounded-lg px-5 py-2.5 hover:brightness-110 active:brightness-95';

const variants = {
  primary: `bg-btn text-btn-ink ${solid}`,
  accent: `bg-accent text-on-accent ${solid}`,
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
      `inline-flex items-center cursor-pointer justify-center gap-2 font-semibold transition duration-150 active:translate-y-px motion-reduce:transition-none motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0 ${variants[this.variant()]}`,
  );
}
