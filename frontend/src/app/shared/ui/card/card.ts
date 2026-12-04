import { Component, booleanAttribute, input } from '@angular/core';

/**
 * Flat panel (white on light, near-black on dark) with a hairline border, as on a Render dashboard. With `heading`, it gets a header row:
 * the title on the left and whatever has the `card-action` attribute on the right,
 * usually a "See all" link, sometimes a segmented control.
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
    class: 'block min-w-0 rounded-xl border border-line bg-card shadow-card',
    // Full class names in the source, so Tailwind finds them.
    '[class]': "flush() ? 'overflow-hidden' : 'p-4.5'",
  },
  template: `
    @if (heading()) {
      <div
        class="mb-3.5 flex items-center justify-between gap-3 [&>a]:inline-flex [&>a]:items-center [&>a]:gap-1 [&>a]:text-[13px] [&>a]:font-medium [&>a]:text-muted [&>a:hover]:text-ink"
      >
        <h2 class="text-[15px] font-semibold">{{ heading() }}</h2>
        <ng-content select="[card-action]" />
      </div>
    }
    <ng-content />
  `,
})
export class Card {
  readonly heading = input<string>();
  readonly flush = input(false, { transform: booleanAttribute });
}
