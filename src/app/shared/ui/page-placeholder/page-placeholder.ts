import { Component, inject } from '@angular/core';
import { PageTitleStrategy } from '../../../core/title/page-title.strategy';

/**
 * Stand-in content for a page that isn't built yet: the route title and a short note.
 * Delete once every feature page has real content.
 */
@Component({
  selector: 'app-page-placeholder',
  template: `
    <section class="mx-auto max-w-295 px-4 pt-4 pb-7">
      <h1 class="text-ink text-3xl font-extrabold tracking-tight">{{ title() }}</h1>
      <p class="text-muted mt-1 text-sm" i18n="@@placeholder.empty">Nothing here yet.</p>
    </section>
  `,
})
export class PagePlaceholder {
  protected readonly title = inject(PageTitleStrategy).pageTitle;
}
