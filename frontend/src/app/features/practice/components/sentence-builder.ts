import { Component, computed, input, output } from '@angular/core';
import type { AnswerResult } from '../../../core/api/models';

const chip =
  'cursor-pointer rounded-md bg-card px-3.5 py-2 text-base font-semibold shadow-card transition-[background-color,scale] duration-150 hover:bg-card-hover active:scale-96 motion-reduce:transition-none disabled:cursor-default disabled:hover:bg-card disabled:active:scale-100';

/**
 * A "build the sentence" question: tapping a word in the bank puts it at the end of the answer
 * line, tapping it there takes it back. A used word leaves its gap in the bank, so the other words
 * stay where they were. Once `result` is set the answer line turns green or red and nothing moves.
 */
@Component({
  selector: 'app-sentence-builder',
  host: { class: 'flex flex-col gap-4' },
  template: `
    <div
      class="flex min-h-15 flex-wrap content-end gap-2 border-b-2 pb-2 transition-colors motion-reduce:transition-none"
      [class]="lineClass()"
      role="group"
      i18n-aria-label="@@practice.build.answer"
      aria-label="Your answer"
      [attr.lang]="lang()"
    >
      @for (i of built(); track i; let position = $index) {
        <button
          type="button"
          [class]="chip"
          animate.enter="animate-scale-in"
          [disabled]="locked()"
          (click)="unplace.emit(position)"
        >
          {{ tokens()[i] }}
        </button>
      }
    </div>
    <div
      class="flex flex-wrap justify-center gap-2"
      role="group"
      i18n-aria-label="@@practice.build.bank"
      aria-label="Words"
      [attr.lang]="lang()"
    >
      @for (token of tokens(); track $index; let i = $index) {
        @let used = built().includes(i);
        <button
          type="button"
          [class]="chip"
          [class.invisible]="used"
          [attr.aria-hidden]="used ? 'true' : null"
          [disabled]="used || locked()"
          (click)="place.emit(i)"
        >
          {{ token }}
        </button>
      }
    </div>
  `,
})
export class SentenceBuilder {
  /** The word bank. */
  readonly tokens = input.required<readonly string[]>();
  /** Bank indexes on the answer line, in order. */
  readonly built = input.required<readonly number[]>();
  readonly result = input<AnswerResult | null>(null);
  readonly disabled = input(false);
  readonly lang = input<string | null>(null);
  readonly place = output<number>();
  /** Position on the answer line to take back. */
  readonly unplace = output<number>();

  protected readonly chip = chip;

  protected readonly locked = computed(() => this.disabled() || this.result() !== null);

  protected readonly lineClass = computed(() => {
    const result = this.result();
    if (!result) return 'border-line';
    return result.correct ? 'border-good' : 'border-bad animate-shake';
  });
}
