import { Component, input } from '@angular/core';
import type { ReviewSummary } from '../../../core/api/models';
import { ArticleWord } from '../../../shared/ui/article-word/article-word';
import { Card } from '../../../shared/ui/card/card';

const stat = 'flex flex-col-reverse rounded-md bg-soft px-2 py-2.5';
const statValue = 'block text-xl leading-tight font-semibold tabular-nums';

/** The side panel: today's counts and the words coming back next. */
@Component({
  imports: [ArticleWord, Card],
  selector: 'app-review-summary',
  host: { class: 'flex flex-col gap-4' },
  template: `
    @let s = summary();
    <app-card
      i18n-heading="@@review.today"
      heading="Today"
      i18n-label="@@review.today.label"
      label="REVIEW"
    >
      <dl class="grid grid-cols-3 gap-2 text-center">
        <div [class]="stat">
          <dt class="text-xs text-muted" i18n="@@review.stat.due">Due</dt>
          <dd [class]="statValue">{{ s.dueReview }}</dd>
        </div>
        <div [class]="stat">
          <dt class="text-xs text-muted" i18n="@@review.stat.new">New</dt>
          <dd [class]="statValue">{{ s.dueNew }}</dd>
        </div>
        <div [class]="stat">
          <dt class="text-xs text-muted" i18n="@@review.stat.learned">Learned</dt>
          <dd [class]="statValue">{{ s.learned }}</dd>
        </div>
      </dl>
      @if (s.learnedThisWeek > 0) {
        <p class="meta mt-3" i18n="@@review.learnedThisWeek">+{{ s.learnedThisWeek }} this week</p>
      }
    </app-card>

    @if (s.comingUp.length) {
      <app-card i18n-heading="@@review.comingUp" heading="Coming up">
        <ul class="flex flex-col divide-y divide-line">
          @for (w of s.comingUp; track w.wordId) {
            <li class="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <span class="min-w-0 truncate font-medium" lang="de">
                @if (w.article) {
                  <app-article-word [article]="w.article">{{ w.word }}</app-article-word>
                } @else {
                  {{ w.word }}
                }
              </span>
              <span class="truncate text-sm text-muted">{{ w.translation }}</span>
            </li>
          }
        </ul>
      </app-card>
    }
  `,
})
export class ReviewSummaryPanel {
  readonly summary = input.required<ReviewSummary>();

  protected readonly stat = stat;
  protected readonly statValue = statValue;
}
