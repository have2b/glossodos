import { Component, afterNextRender, inject, signal } from '@angular/core';
import { authErrorMessage } from '../../core/auth/auth-errors';
import { AuthService, PasskeyCancelled } from '../../core/auth/auth.service';
import { Button } from '../../shared/ui/button/button';
import { PagePlaceholder } from '../../shared/ui/page-placeholder/page-placeholder';

/**
 * Placeholder until phase 6. It already has the two account actions phase 1 needs to be usable:
 * adding a passkey and signing out (phase 6 moves them into "Sign-in methods" and the account card).
 */
@Component({
  imports: [Button, PagePlaceholder],
  selector: 'app-profile-page',
  template: `
    <app-page-placeholder />

    <div class="mt-6 flex flex-wrap gap-3">
      @if (passkeys()) {
        <button
          appButton
          variant="outline"
          type="button"
          class="px-4"
          [disabled]="busy()"
          (click)="addPasskey()"
          i18n="@@auth.passkey.add"
        >
          Add a passkey
        </button>
      }
      <button
        appButton
        variant="danger-outline"
        type="button"
        class="px-4"
        [disabled]="busy()"
        (click)="signOut()"
        i18n="@@auth.signOut"
      >
        Sign out
      </button>
    </div>

    @if (message(); as text) {
      <p role="status" class="text-ink mt-3 text-sm">{{ text }}</p>
    }
  `,
})
export class ProfilePage {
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
