import { Component, booleanAttribute, input } from '@angular/core';

/**
 * A white card raised off the page by a hairline shadow ring instead of a border (Capy-like).
 * With `heading`, it gets a header row: an optional mono `label` over the title on the left, and
 * whatever has the `card-action` attribute on the right, usually a "See all" link or a segmented
 * control.
 *
 * <app-card heading="Your lines">
 *   <a card-action routerLink="/lines">All lines</a>
 *   …body…
 * </app-card>
 *
 * Use `flush` for cards whose content runs to the edges (a header band, a list of rows, an image).
 */
@Component({
  selector: 'app-card',
  host: {
    class: 'block min-w-0 rounded-lg bg-card shadow-card',
    // Full class names in the source, so Tailwind finds them.
    '[class]': "flush() ? 'overflow-hidden' : 'p-4'",
  },
  template: `
    @if (heading()) {
      @if (label()) {
        <p class="label mb-1">{{ label() }}</p>
      }
      <div
        class="mb-3.5 flex items-center justify-between gap-3 [&>a]:inline-flex [&>a]:items-center [&>a]:gap-1 [&>a]:text-[13px] [&>a]:font-medium [&>a]:text-muted [&>a:hover]:text-ink"
      >
        <h2 class="text-sm font-semibold">{{ heading() }}</h2>
        <ng-content select="[card-action]" />
      </div>
    }
    <ng-content />
  `,
})
export class Card {
  readonly heading = input<string>();
  /** Small uppercase line above the heading: "TODAY · 30 XP GOAL". */
  readonly label = input<string>();
  readonly flush = input(false, { transform: booleanAttribute });
}
