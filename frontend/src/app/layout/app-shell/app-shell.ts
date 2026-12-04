import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SideNav } from './side-nav/side-nav';
import { TabBar } from './tab-bar/tab-bar';
import { TopBar } from './top-bar/top-bar';

/**
 * Layout for the signed-in pages, matching the sample:
 * - below 640px: one column, navy top bar, tab bar at the bottom
 * - 640–1023px: 76px icon rail + column
 * - 1024px and up: 248px sidebar + column
 * Only <main> scrolls; the bars stay in place.
 */
@Component({
  imports: [RouterOutlet, SideNav, TabBar, TopBar],
  selector: 'app-shell',
  host: { class: 'block h-full' },
  template: `
    <div class="grid h-full grid-cols-1 sm:grid-cols-[76px_1fr] lg:grid-cols-[248px_1fr]">
      <app-side-nav class="hidden min-h-0 sm:block" />

      <div class="relative flex min-h-0 min-w-0 flex-col">
        <app-top-bar />
        <!-- view-transition-name: route changes animate only this (see withPageTransitions). -->
        <main class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto [view-transition-name:page]">
          <div
            class="mx-auto max-w-295 px-4 pt-4 pb-7 sm:px-6 sm:pt-5 sm:pb-10 lg:px-9 lg:pt-6 lg:pb-12"
          >
            <router-outlet />
          </div>
        </main>
        <app-tab-bar class="sm:hidden" />
      </div>
    </div>
  `,
})
export class AppShell {}
