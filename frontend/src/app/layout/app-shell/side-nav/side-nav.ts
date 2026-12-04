import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { NAV_ITEMS } from '../nav-items';
import { ShellDataService } from '../shell-data.service';

/**
 * Side navigation in the page's gray family, set off by a border (Render-like): compact 32px
 * items, the current one on a slightly darker gray. Icons only from 640px (rail), icons and
 * labels from 1024px (sidebar).
 * Hidden on phones, where the tab bar takes over.
 */
@Component({
  imports: [RouterLink, RouterLinkActive, LucideDynamicIcon],
  selector: 'app-side-nav',
  host: { class: 'block' },
  templateUrl: './side-nav.html',
})
export class SideNav {
  private readonly shell = inject(ShellDataService);

  protected readonly items = NAV_ITEMS;
  protected readonly data = this.shell.data;
  protected readonly initials = this.shell.initials;
  protected readonly profileLabel = $localize`:@@shell.nav.profile:Profile`;
}
