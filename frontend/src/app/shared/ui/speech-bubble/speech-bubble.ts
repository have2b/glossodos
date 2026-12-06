import { Component, computed, input } from '@angular/core';

const tones = {
  neutral: 'bg-card text-ink',
  good: 'bg-good-soft text-good',
  bad: 'bg-bad-soft text-bad',
  accent: 'bg-accent-soft text-accent-ink',
};

export type SpeechBubbleTone = keyof typeof tones;

/**
 * A comic speech bubble with an ink outline and a tail pointing at whoever speaks (usually the
 * mascot). The words are in the comic face, so keep them short. Feedback bubbles should sit
 * inside an aria-live region, or set `live`.
 *
 * <app-speech-bubble tone="good" tail="left" live>Richtig!</app-speech-bubble>
 */
@Component({
  selector: 'app-speech-bubble',
  host: {
    '[class]': 'classes()',
    '[attr.aria-live]': "live() ? 'polite' : null",
  },
  template: `
    <span
      aria-hidden="true"
      class="absolute size-3 rotate-45 border-ink bg-inherit"
      [class]="tailClasses()"
    ></span>
    <span class="relative"><ng-content /></span>
  `,
})
export class SpeechBubble {
  readonly tone = input<SpeechBubbleTone>('neutral');
  /** Where the tail is: the side the speaker stands on. */
  readonly tail = input<'left' | 'bottom' | 'none'>('left');
  readonly live = input(false);

  protected readonly classes = computed(
    () =>
      `relative inline-block rounded-xl border-2 border-ink px-3.5 py-2 font-comic text-lg leading-tight tracking-wide shadow-press-ink [background-clip:padding-box] ${tones[this.tone()]}`,
  );

  protected readonly tailClasses = computed(() => {
    switch (this.tail()) {
      case 'left':
        return '-left-[7px] top-1/2 -mt-1.5 border-b-2 border-l-2';
      case 'bottom':
        return '-bottom-[7px] left-6 border-r-2 border-b-2';
      default:
        return 'hidden';
    }
  });
}
