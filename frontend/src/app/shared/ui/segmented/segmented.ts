import { Component, input, model } from '@angular/core';

export interface SegmentedOption<T> {
  value: T;
  label: string;
  /** Smaller second line, e.g. "30 XP" under "Regular". */
  sub?: string;
}

/**
 * A row of buttons where one is chosen, like radio buttons. Each is a toggle button
 * (aria-pressed), matching the sample. Two-way bind the chosen value with [(value)].
 *
 * <app-segmented label="Daily goal" [options]="goals" [(value)]="goal" />
 */
@Component({
  selector: 'app-segmented',
  host: {
    role: 'group',
    '[attr.aria-label]': 'label()',
    class: 'grid auto-cols-fr grid-flow-col gap-1 rounded-lg border border-line bg-soft p-0.75',
  },
  template: `
    @for (option of options(); track option.value) {
      <button
        type="button"
        class="cursor-pointer rounded-md px-1.5 py-2 text-[13px] font-semibold text-muted transition-colors hover:text-ink aria-pressed:bg-card aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--line-strong)]"
        [attr.aria-pressed]="option.value === value()"
        (click)="value.set(option.value)"
      >
        {{ option.label }}
        @if (option.sub) {
          <small class="block text-[11px] font-medium text-faint">{{ option.sub }}</small>
        }
      </button>
    }
  `,
})
export class Segmented<T> {
  readonly options = input.required<readonly SegmentedOption<T>[]>();
  readonly value = model<T>();
  /** Names the group for screen readers. */
  readonly label = input.required<string>();
}
