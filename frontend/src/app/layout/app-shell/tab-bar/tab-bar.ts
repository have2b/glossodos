import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { NAV_ITEMS } from '../nav-items';

/** Bottom navigation on phones (below 640px). */
@Component({
  imports: [RouterLink, RouterLinkActive, LucideDynamicIcon],
  selector: 'app-tab-bar',
  host: { class: 'block' },
  template: `
    <nav
      i18n-aria-label="@@shell.nav.label"
      aria-label="Main"
      class="bg-card border-line grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom,0px)]"
    >
      @for (item of items; track item.path) {
        <a
          [routerLink]="item.path"
          routerLinkActive
          ariaCurrentWhenActive="page"
          class="group text-muted aria-[current=page]:text-accent-ink relative flex min-w-0 flex-col items-center gap-0.75 px-0.5 pt-2 pb-2.25 text-[10px] font-semibold transition-colors min-[360px]:text-[11px]"
        >
          <!-- Violet marker on the current tab; grows in from the middle. -->
          <span
            class="bg-accent absolute inset-x-[30%] -top-px h-0.75 scale-x-0 rounded-b-xs transition-transform duration-200 ease-out group-aria-[current=page]:scale-x-100"
          ></span>
          <svg
            [lucideIcon]="item.icon"
            [size]="20"
            class="transition-transform duration-200 group-active:scale-90"
          ></svg>
          <!-- German "Wiederholen" / "Fortschritt" are long: never let a label push the grid. -->
          <span class="max-w-full truncate">{{ item.label }}</span>
        </a>
      }
    </nav>
  `,
})
export class TabBar {
  protected readonly items = NAV_ITEMS;
}
