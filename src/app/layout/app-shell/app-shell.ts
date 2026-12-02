import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * Layout for the signed-in pages. For now only a scrolling <main>; the side nav, top bar
 * and tab bar come in F0.4.
 */
@Component({
  imports: [RouterOutlet],
  selector: 'app-shell',
  host: { class: 'block h-full' },
  template: `
    <main class="h-full overflow-y-auto">
      <router-outlet />
    </main>
  `,
})
export class AppShell {}
