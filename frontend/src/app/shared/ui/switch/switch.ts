import { Component, booleanAttribute, input, model } from '@angular/core';

/**
 * On/off toggle. It is a real checkbox (role="switch") laid over the drawn track,
 * so clicks, Space, focus and form semantics come from the browser.
 *
 * <app-switch label="Sound effects" [(checked)]="sound" />
 */
@Component({
  selector: 'app-switch',
  host: { class: 'relative inline-block h-6 w-10 flex-none' },
  template: `
    <input
      type="checkbox"
      role="switch"
      class="peer absolute inset-0 z-1 m-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
      [attr.aria-label]="label()"
      [checked]="checked()"
      [disabled]="disabled()"
      (change)="checked.set($any($event.target).checked)"
    />
    <span
      aria-hidden="true"
      class="absolute inset-0 rounded-full bg-soft-hover transition-colors duration-150 peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:opacity-50 after:absolute after:top-0.75 after:left-0.75 after:size-4.5 after:rounded-full after:bg-white after:shadow-[0_0_0_0.5px_#00000017,0_1px_2px_#00000033] after:transition-transform after:duration-200 after:ease-elastic peer-checked:after:translate-x-4 motion-reduce:transition-none motion-reduce:after:transition-none"
    ></span>
  `,
})
export class Switch {
  readonly checked = model(false);
  /** Names the switch for screen readers; the visible text next to it usually says the same. */
  readonly label = input.required<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
}
