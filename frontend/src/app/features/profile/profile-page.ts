import { Component, afterNextRender, inject, signal } from '@angular/core';
import { authErrorMessage } from '../../core/auth/auth-errors';
import { AuthService, PasskeyCancelled } from '../../core/auth/auth.service';
import { THEME_LABEL } from '../../core/theme/theme.service';
import { PageTitleStrategy } from '../../core/title/page-title.strategy';
import { Button } from '../../shared/ui/button/button';
import { Card } from '../../shared/ui/card/card';
import { LanguageSwitcher } from '../../shared/ui/language-switcher/language-switcher';
import { ThemeSwitcher } from '../../shared/ui/theme-switcher/theme-switcher';

// A settings row as on a dashboard's settings page: what it is on the left, the control on the right.
const row =
  'flex flex-col gap-3 border-t border-line px-4.5 py-4 first-of-type:border-t-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6';
const rowLabel = 'text-sm font-medium';
const rowHint = 'mt-0.5 text-[13px] text-muted';

/**
 * Settings until the rest of the profile arrives in phase 6: theme and language, then the two
 * account actions phase 1 needs (adding a passkey, signing out), which phase 6 moves into
 * "Sign-in methods" and the account card.
 */
@Component({
  imports: [Button, Card, LanguageSwitcher, ThemeSwitcher],
  selector: 'app-profile-page',
  host: { class: 'flex max-w-3xl flex-col gap-5' },
  template: `
    <!-- From 640px the top bar's breadcrumb shows the title, so the heading is for screen readers. -->
    <h1 class="-mb-1 text-3xl font-bold tracking-tight sm:sr-only">{{ title() }}</h1>

    <app-card flush>
      <h2
        class="border-b border-line px-4.5 py-3.5 text-[15px] font-semibold"
        i18n="@@profile.settings.title"
      >
        App settings
      </h2>
      <div [class]="row">
        <div>
          <p [class]="rowLabel">{{ themeLabel }}</p>
          <p [class]="rowHint" i18n="@@profile.settings.theme.hint">
            Follow your device, or keep Glossodos light or dark.
          </p>
        </div>
        <app-theme-switcher labels class="self-start sm:self-auto" />
      </div>
      <div [class]="row">
        <div>
          <p [class]="rowLabel" i18n="@@profile.settings.language">Language</p>
          <p [class]="rowHint" i18n="@@profile.settings.language.hint">
            The language of menus and explanations.
          </p>
        </div>
        <app-language-switcher appearance="surface" class="self-start sm:self-auto" />
      </div>
    </app-card>

    <app-card flush>
      <h2
        class="border-b border-line px-4.5 py-3.5 text-[15px] font-semibold"
        i18n="@@profile.account.title"
      >
        Account
      </h2>
      @if (passkeys()) {
        <div [class]="row">
          <div>
            <p [class]="rowLabel" i18n="@@profile.account.passkey">Passkey</p>
            <p [class]="rowHint" i18n="@@profile.account.passkey.hint">
              Sign in with your fingerprint, face or screen lock instead of a password.
            </p>
          </div>
          <button
            appButton
            variant="outline"
            type="button"
            class="shrink-0 self-start sm:self-auto"
            [disabled]="busy()"
            (click)="addPasskey()"
            i18n="@@auth.passkey.add"
          >
            Add a passkey
          </button>
        </div>
      }
      <div [class]="row">
        <div>
          <p [class]="rowLabel" i18n="@@profile.account.signOut">Sign out</p>
          <p [class]="rowHint" i18n="@@profile.account.signOut.hint">
            Ends your session in this browser.
          </p>
        </div>
        <button
          appButton
          variant="danger-outline"
          type="button"
          class="shrink-0 self-start sm:self-auto"
          [disabled]="busy()"
          (click)="signOut()"
          i18n="@@auth.signOut"
        >
          Sign out
        </button>
      </div>
    </app-card>

    @if (message(); as text) {
      <p role="status" class="text-ink text-sm">{{ text }}</p>
    }
  `,
})
export class ProfilePage {
  protected readonly row = row;
  protected readonly rowLabel = rowLabel;
  protected readonly rowHint = rowHint;
  protected readonly themeLabel = THEME_LABEL;
  protected readonly title = inject(PageTitleStrategy).pageTitle;

  private readonly auth = inject(AuthService);

  protected readonly passkeys = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal<string | null>(null);

  constructor() {
    afterNextRender(() => this.passkeys.set(this.auth.passkeysSupported()));
  }

  protected async addPasskey(): Promise<void> {
    this.message.set(null);
    this.busy.set(true);
    try {
      await this.auth.addPasskey();
      this.message.set(
        $localize`:@@auth.passkey.added:Passkey added. Next time, sign in with it instead of your password.`,
      );
    } catch (error) {
      if (!(error instanceof PasskeyCancelled)) this.message.set(authErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async signOut(): Promise<void> {
    this.busy.set(true);
    try {
      await this.auth.logout();
    } finally {
      this.busy.set(false);
    }
  }
}
