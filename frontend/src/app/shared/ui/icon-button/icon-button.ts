import { Component, computed, input } from '@angular/core';

const tones = {
  /** On a card or the page background. */
  surface: 'bg-card text-ink shadow-card hover:bg-card-hover',
  /** Quiet, on the frame or a header band, e.g. the close button on a bottom sheet. */
  rail: 'text-rail-muted hover:bg-rail-hover hover:text-rail-ink',
};

export type IconButtonTone = keyof typeof tones;

/**
 * Square 32px button (6px corners; 40px on touch) that holds only an icon. The icon has no text, so aria-label is required.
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
      `inline-grid size-8 flex-none cursor-pointer place-items-center rounded-md transition-[background-color,color,scale] duration-150 active:scale-95 pointer-coarse:size-10 ${tones[this.tone()]}`,
  );
}
