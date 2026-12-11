import { Component, computed, inject, input, output } from '@angular/core';
import { LucideVolume2 } from '@lucide/angular';
import { AudioService } from '../../../core/audio/audio.service';
import type { ReviewCard } from '../../../core/api/models';
import { ArticleWord } from '../../../shared/ui/article-word/article-word';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { Pill } from '../../../shared/ui/pill/pill';

const face =
  'col-start-1 row-start-1 flex min-h-72 flex-col rounded-2xl bg-card p-6 shadow-card [backface-visibility:hidden] sm:min-h-80 sm:p-8';

/**
 * A flashcard that turns over in 3D: the word on the front (article color, IPA, part of speech,
 * audio), its meaning on the back (translation, example, forms, zone). Click, Enter or Space turns
 * it; with reduced motion it switches without the turn.
 */
@Component({
  imports: [ArticleWord, IconButton, LucideVolume2, Pill],
  selector: 'app-flashcard',
  host: { class: 'block [perspective:1400px]' },
  template: `
    @let c = card();
    <div
      role="button"
      tabindex="0"
      class="grid cursor-pointer rounded-2xl transition-transform duration-500 ease-[cubic-bezier(.2,.8,.2,1)] [transform-style:preserve-3d] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent motion-reduce:transition-none"
      [style.transform]="flipped() ? 'rotateY(180deg)' : null"
      [attr.aria-label]="ariaLabel()"
      [attr.aria-pressed]="flipped()"
      (click)="flip.emit()"
    >
      <!-- Front -->
      <div [class]="face" [attr.aria-hidden]="flipped()">
        <div class="flex items-center justify-between gap-2">
          <app-pill>{{ partOfSpeech() }}</app-pill>
          <button
            appIconButton
            type="button"
            i18n-aria-label="@@review.listen"
            aria-label="Listen"
            [tabindex]="flipped() ? -1 : 0"
            (click)="speak($event)"
          >
            <svg lucideVolume2 [size]="18" aria-hidden="true"></svg>
          </button>
        </div>
        <div class="my-auto flex flex-col items-center gap-2 py-6 text-center">
          <p
            class="text-[32px] leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-[40px]"
            [attr.lang]="lang()"
          >
            @if (c.article) {
              <app-article-word [article]="c.article">{{ c.word }}</app-article-word>
            } @else {
              {{ c.word }}
            }
          </p>
          @if (showIpa() && c.ipa) {
            <p class="meta text-sm">{{ c.ipa }}</p>
          }
        </div>
        <p class="text-center text-xs text-muted" i18n="@@review.tapToFlip">
          Tap to see the meaning
        </p>
      </div>

      <!-- Back -->
      <div [class]="face + ' [transform:rotateY(180deg)]'" [attr.aria-hidden]="!flipped()">
        <div class="flex items-center justify-between gap-2">
          <p class="text-sm font-semibold text-muted" [attr.lang]="lang()">
            @if (c.article) {
              <app-article-word [article]="c.article">{{ c.word }}</app-article-word>
            } @else {
              {{ c.word }}
            }
          </p>
          <span class="label" i18n="@@review.zone">Zone {{ c.zone }}</span>
        </div>
        <div class="my-auto flex flex-col gap-4 py-4">
          <p class="text-center text-2xl leading-snug font-semibold sm:text-[28px]">
            {{ c.translation }}
          </p>
          @if (c.example) {
            <div class="rounded-md bg-soft px-4 py-3">
              <p class="font-medium" [attr.lang]="lang()">{{ c.example }}</p>
              @if (c.exampleTranslation) {
                <p class="mt-0.5 text-sm text-muted">{{ c.exampleTranslation }}</p>
              }
            </div>
          }
          @if (c.forms.length) {
            <dl class="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
              @for (f of c.forms; track f.kind) {
                <div class="flex gap-1.5">
                  <dt class="text-muted">
                    @switch (f.kind) {
                      @case ('plural') {
                        <ng-container i18n="@@review.form.plural">Plural</ng-container>
                      }
                      @case ('past') {
                        <ng-container i18n="@@review.form.past">Past</ng-container>
                      }
                      @default {
                        <ng-container i18n="@@review.form.builtFrom">Built from</ng-container>
                      }
                    }
                  </dt>
                  <dd class="font-medium" [attr.lang]="lang()">{{ f.value }}</dd>
                </div>
              }
            </dl>
          }
        </div>
      </div>
    </div>
  `,
})
export class Flashcard {
  private readonly audio = inject(AudioService);

  readonly card = input.required<ReviewCard>();
  readonly flipped = input(false);
  readonly showIpa = input(true);
  readonly flip = output();

  protected readonly face = face;
  /** The language being learned, from the course id (`de-a1` → `de`). */
  protected readonly lang = computed(() => this.card().courseId.split('-')[0]);

  protected readonly partOfSpeech = computed(() => {
    switch (this.card().partOfSpeech) {
      case 'noun':
        return $localize`:@@review.pos.noun:Noun`;
      case 'verb':
        return $localize`:@@review.pos.verb:Verb`;
      default:
        return $localize`:@@review.pos.other:Word`;
    }
  });

  protected readonly ariaLabel = computed(() => {
    const c = this.card();
    const word = c.article ? `${c.article} ${c.word}` : c.word;
    return this.flipped()
      ? $localize`:@@review.card.back:${word}:word:: ${c.translation ?? ''}:meaning:. Turn the card back over.`
      : $localize`:@@review.card.front:${word}:word:. Turn the card over to see the meaning.`;
  });

  protected speak(event: Event): void {
    event.stopPropagation();
    const c = this.card();
    const text = c.article ? `${c.article} ${c.word}` : c.word;
    this.audio.say({ url: c.audioUrl, text, language: this.lang() });
  }
}
