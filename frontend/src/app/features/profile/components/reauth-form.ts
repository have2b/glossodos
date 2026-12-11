import { Component, inject, input, output, signal } from '@angular/core';
import { authErrorMessage } from '../../../core/auth/auth-errors';
import { AuthService, PasskeyCancelled } from '../../../core/auth/auth.service';
import { Button } from '../../../shared/ui/button/button';
import { TextInput } from '../../../shared/ui/input/input';

/**
 * "Confirm it's you": signs in again (password or passkey) so a sensitive change, which needs a sign-in
 * in the last 5 minutes, can go ahead. Emits `confirmed` once the new session is in place.
 */
@Component({
  selector: 'app-reauth-form',
  imports: [Button, TextInput],
  template: `
    <div class="rounded-md bg-soft p-3">
      <p class="text-sm font-medium" i18n="@@account.reauth.title">Confirm it’s you</p>
      <p class="mt-0.5 text-[13px] text-muted" i18n="@@account.reauth.body">
        You signed in a while ago. Sign in again to go on.
      </p>
      @if (password()) {
        <form
          class="mt-3 flex flex-col gap-2 sm:flex-row"
          (submit)="$event.preventDefault(); withPassword()"
        >
          <label class="sr-only" for="reauth-password" i18n="@@auth.password">Password</label>
          <input
            appInput
            id="reauth-password"
            name="password"
            type="password"
            autocomplete="current-password"
            class="flex-1"
            [value]="secret()"
            (input)="secret.set($any($event.target).value)"
            [disabled]="busy()"
            required
          />
          <button
            appButton
            variant="primary"
            type="submit"
            [disabled]="busy() || !secret()"
            i18n="@@account.reauth.confirm"
          >
            Confirm
          </button>
        </form>
      }
      @if (passkey() && auth.passkeysSupported()) {
        <button
          appButton
          type="button"
          class="mt-2"
          [disabled]="busy()"
          (click)="withPasskey()"
          i18n="@@account.reauth.passkey"
        >
          Use a passkey
        </button>
      }
      @if (error(); as message) {
        <p class="mt-2 text-[13px] text-bad" role="alert">{{ message }}</p>
      }
    </div>
  `,
})
export class ReauthForm {
  /** The account's email, to sign in with its password. */
  readonly email = input<string | null>(null);
  readonly password = input(true);
  readonly passkey = input(false);
  readonly confirmed = output<void>();

  protected readonly auth = inject(AuthService);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly secret = signal('');

  protected async withPassword(): Promise<void> {
    const email = this.email();
    if (!email || !this.secret()) return;
    await this.run(() => this.auth.login(email, this.secret(), true));
  }

  protected withPasskey(): Promise<void> {
    return this.run(() => this.auth.loginWithPasskey());
  }

  private async run(signIn: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await signIn();
      this.secret.set('');
      this.confirmed.emit();
    } catch (error) {
      if (!(error instanceof PasskeyCancelled)) this.error.set(authErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
