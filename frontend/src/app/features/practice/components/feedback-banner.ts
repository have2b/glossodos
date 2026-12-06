import { Component, computed, input } from '@angular/core';
import { LucideCircleCheck, LucideCircleX } from '@lucide/angular';
import type { AnswerResult } from '../../../core/api/models';
import { Sfx } from '../../../shared/ui/sfx/sfx';

/** "Right!" in the language being learned, as a teacher of it would say it. */
const PRAISE: Record<string, string> = { de: 'Richtig!', en: 'Correct!', vi: 'Chính xác!' };

/**
 * How the answer went: praise in the target language when right; otherwise the right answer.
 * The note (a rule, a memory aid) follows either way. Put it inside a live region so it is read out.
 */
@Component({
  imports: [LucideCircleCheck, LucideCircleX, Sfx],
  selector: 'app-feedback-banner',
  host: {
    class:
      'relative flex items-start gap-3 rounded-lg border-2 border-ink px-4 py-3.5 shadow-press-ink',
    '[class]': "result().correct ? 'bg-good-soft text-good' : 'bg-bad-soft text-bad'",
  },
  template: `
    @let r = result();
    @if (r.correct) {
      <svg lucideCircleCheck [size]="22" class="mt-px shrink-0" aria-hidden="true"></svg>
    } @else {
      <svg lucideCircleX [size]="22" class="mt-px shrink-0" aria-hidden="true"></svg>
    }
    <div class="min-w-0">
      <b class="block font-comic text-2xl leading-none font-normal tracking-wide">
        @if (r.correct) {
          @if (praise(); as p) {
            <span [attr.lang]="lang()">{{ p }}</span>
          } @else {
            <ng-container i18n="@@practice.feedback.right">Correct!</ng-container>
          }
        } @else if (r.skipped) {
          <ng-container i18n="@@practice.feedback.skipped">Skipped.</ng-container>
        } @else {
          <ng-container i18n="@@practice.feedback.wrong">Not quite.</ng-container>
        }
      </b>
      <p class="text-sm text-ink [overflow-wrap:anywhere]">
        @if (!r.correct) {
          <ng-container i18n="@@practice.feedback.answer"
            >Answer: <strong [attr.lang]="lang()">{{ r.correctAnswer }}</strong
            >.</ng-container
          >
        }
        {{ r.note }}
      </p>
    </div>
    @if (!r.skipped) {
      <app-sfx
        class="absolute -top-4 right-3 text-2xl"
        [tone]="r.correct ? 'good' : 'bad'"
        [tilt]="r.correct ? -8 : 7"
        >{{ r.correct ? 'DING!' : 'BZZT!' }}</app-sfx
      >
    }
  `,
})
export class FeedbackBanner {
  readonly result = input.required<AnswerResult>();
  /** The target language, e.g. `de`. */
  readonly lang = input.required<string>();

  protected readonly praise = computed(() => PRAISE[this.lang()] ?? null);
}
