import { Component, inject } from '@angular/core';
import { PageTitleStrategy } from '../../../core/title/page-title.strategy';
import { Mascot } from '../mascot/mascot';

/**
 * Stand-in content for a page that isn't built yet: a small comic empty state with Pip asleep.
 * From 640px the top bar already shows the title, so the heading is kept for screen readers only.
 * Delete once every feature page has real content.
 */
@Component({
  imports: [Mascot],
  selector: 'app-page-placeholder',
  template: `
    <section>
      <h1 class="text-ink text-3xl font-bold tracking-tight sm:sr-only">{{ title() }}</h1>
      <div
        class="halftone mt-4 flex flex-col items-center gap-3 rounded-xl bg-card px-6 py-10 text-center shadow-card sm:mt-0"
      >
        <app-mascot pose="sleeping" [size]="128" pop />
        <p class="display text-4xl" i18n="@@placeholder.soon">Next train soon</p>
        <p class="text-muted text-sm" i18n="@@placeholder.empty">Nothing here yet.</p>
      </div>
    </section>
  `,
})
export class PagePlaceholder {
  protected readonly title = inject(PageTitleStrategy).pageTitle;
}
