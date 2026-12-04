import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideFlame } from '@lucide/angular';
import { PageTitleStrategy } from '../../../core/title/page-title.strategy';
import { LanguageSwitcher } from '../../../shared/ui/language-switcher/language-switcher';
import { Pill } from '../../../shared/ui/pill/pill';
import { ThemeSwitcher } from '../../../shared/ui/theme-switcher/theme-switcher';
import { ShellDataService } from '../shell-data.service';

/**
 * A thin 56px header with a hairline under it, as on a Render dashboard.
 * Phone: logo, streak and avatar. Tablet and up: an "app / page" breadcrumb, then the language
 * and theme switchers and the streak.
 */
@Component({
  imports: [RouterLink, LucideFlame, LanguageSwitcher, Pill, ThemeSwitcher],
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
