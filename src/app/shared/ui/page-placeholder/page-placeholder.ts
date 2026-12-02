import { Component, inject } from '@angular/core';
import { PageTitleStrategy } from '../../../core/title/page-title.strategy';

/**
 * Stand-in content for a page that isn't built yet: the route title and a short note.
 * From 640px the top bar already shows the title, so the heading is kept for screen readers only.
 * Delete once every feature page has real content.
 */
@Component({
  selector: 'app-page-placeholder',
  template: `
    <section>
      <h1 class="text-ink text-3xl font-extrabold tracking-tight sm:sr-only">{{ title() }}</h1>
      <p class="text-muted mt-1 text-sm sm:mt-0" i18n="@@placeholder.empty">Nothing here yet.</p>
    </section>
  `,
})
export class PagePlaceholder {
  protected readonly title = inject(PageTitleStrategy).pageTitle;
}
