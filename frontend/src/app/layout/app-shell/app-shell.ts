import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SettingsStore } from '../../core/settings/settings.store';
import { SideNav } from './side-nav/side-nav';
import { TabBar } from './tab-bar/tab-bar';
import { TicketToast } from './ticket-toast';
import { TopBar } from './top-bar/top-bar';

/**
 * Layout for the signed-in pages, Capy style: a gray frame with the navigation on it, and the page
 * in a lighter content sheet with rounded corners, inset 8px from the frame.
 * - below 640px: no frame; top bar, page, tab bar at the bottom
 * - 640–1023px: 68px icon rail + sheet
 * - 1024px and up: 240px sidebar + sheet
 * Only <main> scrolls; the bars stay in place.
 */
@Component({
  imports: [RouterOutlet, SideNav, TabBar, TicketToast, TopBar],
  selector: 'app-shell',
  host: { class: 'block h-full' },
  template: `
    <div class="grid h-full grid-cols-1 sm:grid-cols-[68px_1fr] lg:grid-cols-[240px_1fr]">
      <app-side-nav class="hidden min-h-0 sm:block" />

      <div
        class="bg-panel relative flex min-h-0 min-w-0 flex-col sm:my-2 sm:mr-2 sm:overflow-hidden sm:rounded-xl sm:shadow-card"
      >
        <app-top-bar />
        <!--
          view-transition-name: route changes animate only this (see withPageTransitions).
          It also makes <main> a stacking context, so z-10 lifts the whole of it (and the bottom
          sheets fixed inside it) above the tab bar.
        -->
        <main
          class="relative z-10 min-h-0 flex-1 overflow-x-hidden overflow-y-auto [view-transition-name:page]"
        >
          <div
            class="mx-auto max-w-280 px-4 pt-5 pb-8 sm:px-6 sm:pt-6 sm:pb-10 lg:px-8 lg:pt-7 lg:pb-12"
          >
            <router-outlet />
          </div>
        </main>
        <app-tab-bar class="sm:hidden" />
      </div>
    </div>
    <app-ticket-toast />
  `,
})
export class AppShell {
  constructor() {
    // Settings (IPA, sound, time zone) follow the session on every signed-in page.
    inject(SettingsStore).start();
  }
}
