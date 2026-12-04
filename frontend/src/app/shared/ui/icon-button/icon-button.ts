import { Component, computed, input } from '@angular/core';

const tones = {
  /** On a card or the page background. */
  surface: 'border border-line bg-card text-ink hover:bg-soft',
  /** On the rail color, e.g. the close button on a bottom sheet's header band. */
  rail: 'bg-rail-hover text-rail-ink hover:bg-rail-active',
};

export type IconButtonTone = keyof typeof tones;

/**
 * Square 36px button (8px corners) that holds only an icon. The icon has no text, so aria-label is required.
 *
 * <button appIconButton type="button" aria-label="Close"><svg lucideX [size]="18"></svg></button>
 */
@Component({
  selector: 'button[appIconButton], a[appIconButton]',
  template: '<ng-content />',
  host: {
    '[class]': 'classes()',
    '[attr.aria-label]': 'ariaLabel()',
  },
})
export class IconButton {
  readonly ariaLabel = input.required<string>({ alias: 'aria-label' });
  readonly tone = input<IconButtonTone>('surface');

  protected readonly classes = computed(
    () =>
      `inline-grid size-9 flex-none cursor-pointer place-items-center rounded-lg transition-colors ${tones[this.tone()]}`,
  );
}
