import { Component, input, output } from '@angular/core';
import type { AnswerResult } from '../../../core/api/models';

const base =
  'flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-lg border bg-card p-3.5 text-left text-base font-semibold shadow-card transition-[background-color,border-color,scale,box-shadow] duration-150 active:enabled:scale-98 motion-reduce:transition-none disabled:cursor-default';

const states = {
  idle: 'border-transparent hover:bg-card-hover',
  /** Picked, not yet checked: outlined in ink with the comic offset shadow. */
  selected: 'border-ink shadow-press-ink! -translate-y-px translate-x-px',
  right: 'border-good bg-good-soft',
  /** The learner's pick, and it was right. */
  rightPicked: 'border-good bg-good-soft animate-pop',
  wrong: 'border-bad bg-bad-soft animate-shake',
  /** Neither picked nor the answer, once checked. */
  rest: 'border-transparent opacity-70',
};

/**
 * The options of a choice, gap, article or listening question, numbered for the 1–9 keys. Once
 * `result` is set they lock: the right option turns green (popping if it was picked), a wrong pick
 * turns red and shakes.
 */
@Component({
  selector: 'app-choice-options',
  host: {
    role: 'group',
    class: 'grid grid-cols-1 gap-2.5',
    // Articles (der/die/das) in one row of three from 640px, the rest in two columns.
    '[class]': "options().length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'",
  },
  template: `
    @for (option of options(); track $index; let i = $index) {
      <button
        type="button"
        [class]="classes(i)"
        [attr.aria-pressed]="selection() === i"
        [disabled]="locked()"
        (click)="pick.emit(i)"
      >
        <kbd class="kbd" aria-hidden="true">{{ i + 1 }}</kbd>
        <span class="min-w-0 [overflow-wrap:anywhere]" [attr.lang]="lang()">{{ option }}</span>
      </button>
    }
  `,
})
export class ChoiceOptions {
  readonly options = input.required<readonly string[]>();
  readonly selection = input<number | null>(null);
  /** The graded answer; locks the options and shows right and wrong. */
  readonly result = input<AnswerResult | null>(null);
  /** No picking, e.g. while the answer is being checked. */
  readonly disabled = input(false);
  /** Language of the options (null when they are in the UI language, as for listening). */
  readonly lang = input<string | null>(null);
  readonly pick = output<number>();

  protected locked(): boolean {
    return this.disabled() || this.result() !== null;
  }

  protected classes(i: number): string {
    const result = this.result();
    const picked = this.selection() === i;
    let state: keyof typeof states;
    if (!result) {
      state = picked ? 'selected' : 'idle';
    } else if (this.options()[i] === result.correctAnswer) {
      state = picked && result.correct ? 'rightPicked' : 'right';
    } else {
      state = picked ? 'wrong' : 'rest';
    }
    return `${base} ${states[state]}`;
  }
}
