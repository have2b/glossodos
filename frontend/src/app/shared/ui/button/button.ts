import { Component, computed, input } from '@angular/core';

// App buttons (Capy-like): compact, 6px corners, a hairline shadow ring instead of a border, a
// shade change on hover and a small squeeze on press. 32px, or 40px where the pointer is coarse.
const app = 'min-h-8 rounded-md px-3 py-1.5 text-sm pointer-coarse:min-h-10 pointer-coarse:px-3.5';

// The comic press button: a hard offset shadow, nudged up and right; on hover it settles into its
// shadow, as if pressed. One per screen, for the main action.
const press =
  'min-h-10 rounded-lg border px-4 py-2 text-sm -translate-y-px translate-x-px hover:enabled:translate-0 hover:enabled:shadow-none aria-disabled:pointer-events-none [&:is(a):hover]:translate-0 [&:is(a):hover]:shadow-none';

const variants = {
  /** The default: a raised white button for most actions. */
  secondary: `bg-card text-ink shadow-card hover:bg-card-hover ${app}`,
  /** A solid blue action, e.g. "Start a new line" in a dialog. */
  primary: `bg-accent text-on-accent border border-[color-mix(in_oklch,var(--accent)_80%,black)] shadow-[inset_0_1px_0_#ffffff1f] hover:bg-[color-mix(in_oklch,var(--accent)_92%,white)] ${app}`,
  /** Blue text on a pale blue fill. */
  soft: `bg-accent-soft text-accent-ink hover:bg-[color-mix(in_oklch,var(--accent)_24%,transparent)] ${app}`,
  /** No box until hovered: toolbar and dismiss actions. */
  ghost: `text-muted hover:bg-soft hover:text-ink ${app}`,
  danger: `bg-bad text-white hover:brightness-110 ${app}`,
  'danger-soft': `bg-bad-soft text-bad hover:bg-[color-mix(in_oklch,var(--bad)_16%,transparent)] ${app}`,
  /** The one main action on a screen: solid ink with a gray offset shadow. */
  press: `bg-btn text-btn-ink border-btn shadow-press hover:enabled:bg-btn/90 ${press}`,
  /** The main action on a colored or comic background: outlined in ink. */
  'press-outline': `bg-card text-ink border-ink shadow-press-ink hover:enabled:bg-card-hover ${press}`,
};

export type ButtonVariant = keyof typeof variants;

/**
 * Styles a native <button> or <a> instead of wrapping one, so type, disabled,
 * focus, aria-* and (click) keep their built-in behaviour.
 *
 * <button appButton variant="press" type="submit">Sign in</button>
 * <a appButton variant="primary" routerLink="/practice">Continue lesson</a>
 * <button appButton type="button">Google</button>
 * <button appButton variant="danger-soft" type="button">Delete</button>
 * <button appButton variant="ghost" type="button">Skip</button>
 */
@Component({
  selector: 'button[appButton], a[appButton]',
  template: '<ng-content />',
  host: { '[class]': 'classes()' },
})
export class Button {
  readonly variant = input<ButtonVariant>('secondary');

  protected readonly classes = computed(
    () =>
      `inline-flex items-center cursor-pointer justify-center gap-2 font-semibold transition-[translate,scale,background-color,box-shadow,color] duration-150 ease-out-soft active:enabled:scale-98 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-45 ${variants[this.variant()]}`,
  );
}
