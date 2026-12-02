import { Component, computed, input } from '@angular/core';
import type { GermanArticle } from '../../../core/api/models';

export type { GermanArticle };

/** Gender colors: der blue, die red, das green. */
const colors: Record<GermanArticle, string> = {
  der: 'text-der',
  die: 'text-die',
  das: 'text-das',
};

/**
 * A German noun with its article in front, colored by gender. The article is drawn at
 * 0.55em, so it stays small next to a big heading and scales with the surrounding text.
 *
 * <h3 class="text-3xl"><app-article-word article="der">Bahnhof</app-article-word></h3>
 */
@Component({
  selector: 'app-article-word',
  host: { lang: 'de' },
  // &ngsp; is a space Angular keeps; a plain one between the tags would be stripped.
  template: `<span class="align-middle font-sans text-[.55em] font-bold" [class]="color()">{{
      article()
    }}</span
    >&ngsp;<ng-content />`,
})
export class ArticleWord {
  readonly article = input.required<GermanArticle>();

  protected readonly color = computed(() => colors[this.article()]);
}
