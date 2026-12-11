import { Component, computed, inject, input } from '@angular/core';
import { LucideVolume2 } from '@lucide/angular';
import { AudioService } from '../../../core/audio/audio.service';
import type { Question, QuestionKind } from '../../../core/api/models';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';

const kinds: Record<QuestionKind, string> = {
  choice: $localize`:@@practice.kind.choice:Choose the translation`,
  gap: $localize`:@@practice.kind.gap:Fill the gap`,
  article: $localize`:@@practice.kind.article:Pick the article`,
  build: $localize`:@@practice.kind.build:Build the sentence`,
  listen: $localize`:@@practice.kind.listen:What did you hear?`,
  speak: $localize`:@@practice.kind.speak:Say it`,
};

/**
 * The question: what kind it is and where, then the sentence (gap, article, listen) or the task
 * (choice, build), and a hint. `___` in a sentence becomes a blank, filled with the right answer
 * once checked. A listening sentence stays blurred, and hidden from screen readers, until then.
 */
@Component({
  imports: [IconButton, LucideVolume2],
  selector: 'app-question-prompt',
  host: { class: 'block' },
  template: `
    @let q = question();
    <p class="label mb-2">
      {{ kind() }} · <span [attr.lang]="lang()">{{ station() }}</span>
    </p>
    <div class="flex items-center gap-3">
      @if (q.kind === 'listen') {
        <button
          type="button"
          class="grid size-13 shrink-0 cursor-pointer place-items-center rounded-lg border border-btn bg-btn text-btn-ink shadow-press transition hover:translate-0 hover:shadow-none active:scale-95 -translate-y-px translate-x-px motion-reduce:transition-none"
          i18n-aria-label="@@practice.play"
          aria-label="Play the sentence"
          (click)="play()"
        >
          <svg lucideVolume2 [size]="22" aria-hidden="true"></svg>
        </button>
      } @else if (q.kind === 'speak' && q.audioUrl) {
        <button
          appIconButton
          type="button"
          class="shrink-0"
          i18n-aria-label="@@practice.speak.model"
          aria-label="Hear how it sounds"
          (click)="play()"
        >
          <svg lucideVolume2 [size]="18" aria-hidden="true"></svg>
        </button>
      }
      <h2 class="min-w-0 text-2xl leading-tight font-bold [overflow-wrap:anywhere] sm:text-[30px]">
        @if (sentence(); as parts) {
          <span
            class="transition-[filter] duration-300 motion-reduce:transition-none"
            [class.blur-[5px]]="hidden()"
            [class.select-none]="hidden()"
            [attr.aria-hidden]="hidden() ? 'true' : null"
            [attr.lang]="lang()"
          >
            @for (part of parts; track $index; let last = $last) {
              {{ part }}
              @if (!last) {
                <span
                  class="inline-block min-w-22.5 border-b-3 border-accent px-1 text-center text-accent-ink"
                  >{{ answer() ?? '&nbsp;' }}</span
                >
              }
            }
          </span>
          @if (hidden()) {
            <span class="sr-only" i18n="@@practice.listen.hidden"
              >The sentence shows once you answer.</span
            >
          }
        } @else {
          {{ q.instruction }}
          @if (hidden()) {
            <span class="sr-only" i18n="@@practice.listen.hidden"
              >The sentence shows once you answer.</span
            >
          }
        }
      </h2>
    </div>
    @if (q.hint) {
      <p class="mt-1.5 text-sm text-muted">{{ q.hint }}</p>
    }
  `,
})
export class QuestionPrompt {
  private readonly audio = inject(AudioService);

  readonly question = input.required<Question>();
  /** The station's name (target language). */
  readonly station = input.required<string>();
  /** The target language, e.g. `de`. */
  readonly lang = input.required<string>();
  /** The right answer, once checked. */
  readonly answer = input<string | null>(null);
  /** For `listen`: the sentence that was spoken, from the answer result. */
  readonly transcript = input<string | null>(null);

  protected readonly kind = computed(() => kinds[this.question().kind]);

  /**
   * The sentence split at its blanks, for the kinds that show one; null shows the instruction. A
   * listening question has no text until answered (the clip stands in for it), then its transcript.
   */
  protected readonly sentence = computed(() => {
    const q = this.question();
    const text = q.text ?? (q.kind === 'listen' ? this.transcript() : null);
    return text && q.kind !== 'choice' && q.kind !== 'build' ? text.split('___') : null;
  });

  protected readonly hidden = computed(
    () => this.question().kind === 'listen' && this.answer() === null,
  );

  play(): void {
    const q = this.question();
    this.audio.say({ url: q.audioUrl, text: q.text, language: this.lang() });
  }
}
