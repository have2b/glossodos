import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideFlame } from '@lucide/angular';
import { PageTitleStrategy } from '../../../core/title/page-title.strategy';
import { LanguageSwitcher } from '../../../shared/ui/language-switcher/language-switcher';
import { ShellDataService } from '../shell-data.service';

/**
 * Phone: navy bar with logo, streak and avatar.
 * Tablet and up: page background with the page title, language switcher and streak.
 */
@Component({
  imports: [RouterLink, LucideFlame, LanguageSwitcher],
  selector: 'app-top-bar',
  host: { class: 'block' },
  templateUrl: './top-bar.html',
})
export class TopBar {
  private readonly shell = inject(ShellDataService);

  protected readonly title = inject(PageTitleStrategy).pageTitle;
  protected readonly data = this.shell.data;
  protected readonly initials = this.shell.initials;
  protected readonly profileLabel = $localize`:@@shell.nav.profile:Profile`;
}
