import { Component, computed, inject, input, signal } from '@angular/core';
import { LucideCheck, LucidePlus, LucideVolume2 } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import type { WordForm, WordOfDay } from '../../../core/api/models';
import { AudioService } from '../../../core/audio/audio.service';
import { SettingsStore } from '../../../core/settings/settings.store';
import { ArticleWord } from '../../../shared/ui/article-word/article-word';
import { Button } from '../../../shared/ui/button/button';
import { Card } from '../../../shared/ui/card/card';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { ReviewService } from '../../review/data/review.service';
import { languageOf } from '../course-language';

const formLabels: Record<WordForm['kind'], string> = {
  plural: $localize`:@@home.word.form.plural:Plural`,
  past: $localize`:@@home.word.form.past:Past`,
  builtFrom: $localize`:@@home.word.form.builtFrom:Built from`,
};

/** One word a day from the active line, to hear and to add to the review deck. */
@Component({
  imports: [ArticleWord, Button, Card, IconButton, LucideCheck, LucidePlus, LucideVolume2],
  selector: 'app-word-of-day-card',
  host: { class: 'block' },
  template: `
    @let w = word();
    <app-card
      class="h-full"
      i18n-heading="@@home.word"
      heading="Word of the day"
      [label]="w.course ? w.course.name + ' ' + w.course.level : undefined"
    >
      <div class="flex items-start gap-3">
        <div class="min-w-0 flex-1">
          <p
            class="text-2xl leading-tight font-semibold [overflow-wrap:anywhere]"
            [attr.lang]="lang()"
          >
            @if (w.article) {
              <app-article-word [article]="w.article">{{ w.word }}</app-article-word>
            } @else {
              {{ w.word }}
            }
          </p>
          @if (showIpa() && w.ipa) {
            <p class="meta mt-0.5" [attr.lang]="lang()">{{ w.ipa }}</p>
          }
          @if (w.translation) {
            <p class="mt-1 text-muted">{{ w.translation }}</p>
          }
        </div>
        @if (audio.canSay({ url: w.audioUrl, text: w.word })) {
          <button
            appIconButton
            type="button"
            i18n-aria-label="@@home.word.listen"
            aria-label="Listen"
            (click)="listen()"
          >
            <svg lucideVolume2 [size]="16" aria-hidden="true"></svg>
          </button>
        }
      </div>

      @if (w.example) {
        <blockquote class="mt-3 border-l-2 border-line pl-3 text-sm">
          <p class="italic" [attr.lang]="lang()">{{ w.example }}</p>
          @if (w.exampleTranslation) {
            <p class="mt-0.5 text-muted">{{ w.exampleTranslation }}</p>
          }
        </blockquote>
      }

      @if (w.forms.length) {
        <dl class="mt-3 flex flex-col gap-1 text-sm">
          @for (f of w.forms; track f.kind) {
            <div class="flex gap-2">
              <dt class="label w-22 shrink-0 pt-0.5">{{ formLabel(f.kind) }}</dt>
              <dd class="min-w-0" [attr.lang]="lang()">{{ f.value }}</dd>
            </div>
          }
        </dl>
      }

      <div class="mt-4 flex flex-wrap items-center gap-3" aria-live="polite">
        @if (inDeck()) {
          <span class="inline-flex items-center gap-1.5 text-sm font-medium text-good">
            <svg lucideCheck [size]="16" aria-hidden="true"></svg>
            <ng-container i18n="@@home.word.inDeck">In your review deck</ng-container>
          </span>
        } @else {
          <button
            appButton
            variant="soft"
            type="button"
            [disabled]="busy() || !w.course"
            (click)="add()"
          >
            <svg lucidePlus [size]="16" aria-hidden="true"></svg>
            <ng-container i18n="@@home.word.add">Add to my review deck</ng-container>
          </button>
          @if (failed()) {
            <span class="text-sm text-bad" role="alert" i18n="@@home.word.addFailed"
              >Couldn't add it. Try again.</span
            >
          }
        }
      </div>
    </app-card>
  `,
})
export class WordOfDayCard {
  readonly word = input.required<WordOfDay>();

  protected readonly audio = inject(AudioService);
  protected readonly showIpa = inject(SettingsStore).showIpa;
  private readonly review = inject(ReviewService);

  protected readonly lang = computed(() => languageOf(this.word().id));
  private readonly added = signal(false);
  protected readonly inDeck = computed(() => this.added() || this.word().inDeck === true);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected formLabel(kind: WordForm['kind']): string {
    return formLabels[kind];
  }

  protected listen(): void {
    const w = this.word();
    const text = w.article ? `${w.article} ${w.word}` : w.word;
    this.audio.say({ url: w.audioUrl, text, language: this.lang() });
  }

  protected async add(): Promise<void> {
    const w = this.word();
    if (!w.course) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      await firstValueFrom(this.review.add(w.id, w.course.id));
      this.added.set(true);
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
