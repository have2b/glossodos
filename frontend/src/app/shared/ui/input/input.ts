import { Directive, booleanAttribute, computed, input } from '@angular/core';

/**
 * Styles a native text field (input, select, textarea) as a compact dashboard field: hairline
 * border, violet focus ring. A directive, not a wrapper, so forms, autocomplete and aria-*
 * work as usual. `invalid` turns the border red and sets aria-invalid.
 *
 * <input appInput id="email" type="email" formControlName="email" [invalid]="showError" />
 */
@Directive({
  selector: 'input[appInput], select[appInput], textarea[appInput]',
  host: {
    '[class]': 'classes()',
    '[attr.aria-invalid]': 'invalid() || null',
  },
})
export class TextInput {
  readonly invalid = input(false, { transform: booleanAttribute });

  protected readonly classes = computed(
    () =>
      `w-full rounded-lg border bg-card px-3 py-2 text-sm text-ink transition-[border-color,box-shadow] outline-none placeholder:text-faint focus:ring-3 disabled:cursor-not-allowed disabled:opacity-50 ${
        this.invalid()
          ? 'border-bad focus:ring-bad/20'
          : 'border-line hover:border-line-strong focus:border-accent focus:ring-accent/20'
      }`,
  );
}
