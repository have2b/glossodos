import { Component, ElementRef, Injector, afterNextRender, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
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
 *
 * For keyboard and screen reader users: a skip link to <main> comes first, and moving to another
 * page puts focus on its h1 (and scrolls <main> to the top), so the new page is announced and Tab
 * starts from its content instead of the link that was clicked.
 */
@Component({
  imports: [RouterOutlet, SideNav, TabBar, TicketToast, TopBar],
  selector: 'app-shell',
  host: { class: 'block h-full' },
  template: `
    <a
      href="#main"
      class="sr-only rounded-md bg-card px-3 py-2 text-sm font-semibold shadow-card focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-60"
      (click)="skip($event)"
      i18n="@@shell.skip"
      >Skip to content</a
    >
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
          #main
          id="main"
          tabindex="-1"
          class="relative z-10 outline-none min-h-0 flex-1 overflow-x-hidden overflow-y-auto [view-transition-name:page]"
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
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

  constructor() {
    // Settings (IPA, sound, time zone) follow the session on every signed-in page.
    inject(SettingsStore).start();

    const injector = inject(Injector);
    let path: string | null = null;
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => {
        const next = e.urlAfterRedirects.split(/[?#]/)[0];
        // Not on the first page (focus starts at the top anyway), nor when only the query changes
        // (a station picked on a line).
        const moved = path !== null && path !== next;
        path = next;
        if (moved) afterNextRender(() => this.focusPage(), { injector });
      });
  }

  /** The base href would turn "#main" into a page load: focus it here instead. */
  protected skip(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
  }

  private focusPage(): void {
    const main = this.main().nativeElement;
    main.scrollTop = 0;
    const heading = main.querySelector<HTMLElement>('h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    } else {
      main.focus({ preventScroll: true });
    }
  }
}
