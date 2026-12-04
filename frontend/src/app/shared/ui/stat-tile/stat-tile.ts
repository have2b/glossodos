import { Component, booleanAttribute, input } from '@angular/core';
import { LucideDynamicIcon, type LucideIcon } from '@lucide/angular';

/**
 * One number with a label above and a caption below, e.g. on the Progress page.
 * Set `up` to show the caption in green when it describes an improvement.
 *
 * <app-stat-tile [icon]="LucideBookA" label="Words" value="486" caption="+38 this week" up />
 */
@Component({
  imports: [LucideDynamicIcon],
  selector: 'app-stat-tile',
  host: { class: 'block rounded-xl border border-line bg-card px-4 py-3.5' },
  template: `
    <p
      class="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.08em] text-muted uppercase"
    >
      @if (icon(); as icon) {
        <svg [lucideIcon]="icon" [size]="14" aria-hidden="true"></svg>
      }
      {{ label() }}
    </p>
    <b
      class="mt-1.5 block font-display text-[30px] leading-none font-extrabold tracking-tight tabular-nums"
      >{{ value() }}</b
    >
    @if (caption()) {
      <small class="text-xs" [class]="up() ? 'font-semibold text-good' : 'text-muted'">{{
        caption()
      }}</small>
    }
  `,
})
export class StatTile {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly icon = input<LucideIcon>();
  readonly caption = input<string>();
  readonly up = input(false, { transform: booleanAttribute });
}
