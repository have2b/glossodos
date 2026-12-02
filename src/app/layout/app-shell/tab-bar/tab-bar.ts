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
          class="group text-muted aria-[current=page]:text-ink relative flex flex-col items-center gap-0.75 px-0.5 pt-2 pb-2.25 text-[11px] font-semibold"
        >
          <!-- Orange marker on the current tab -->
          <span
            class="bg-accent absolute inset-x-[30%] -top-px hidden h-0.75 rounded-b-[3px] group-aria-[current=page]:block"
          ></span>
          <svg [lucideIcon]="item.icon" [size]="22"></svg>
          {{ item.label }}
        </a>
      }
    </nav>
  `,
})
export class TabBar {
  protected readonly items = NAV_ITEMS;
}
