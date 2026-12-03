import { Component, afterNextRender, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideKeyRound } from '@lucide/angular';
import { authErrorMessage } from '../../core/auth/auth-errors';
import { AuthService, PasskeyCancelled } from '../../core/auth/auth.service';
import { safeReturnUrl } from '../../core/auth/return-url';
import { Button } from '../../shared/ui/button/button';
import { AuthHero } from './components/auth-hero/auth-hero';
import { SignInForm } from './components/sign-in-form/sign-in-form';
import { SignUpForm } from './components/sign-up-form/sign-up-form';

type AuthMode = 'sign-in' | 'sign-up';

@Component({
  imports: [AuthHero, Button, LucideKeyRound, SignInForm, SignUpForm],
  selector: 'app-authentication',
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
  templateUrl: './authentication.html',
})
export class Authentication {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly mode = signal<AuthMode>('sign-in');

  protected readonly tabs: { label: string; value: AuthMode }[] = [
    // Text in TypeScript is marked with $localize instead of the i18n attribute.
    { label: $localize`:@@auth.tab.signIn:Sign in`, value: 'sign-in' },
    { label: $localize`:@@auth.tab.signUp:Create account`, value: 'sign-up' },
  ];

  /** Shown once the browser says it supports passkeys (the page is prerendered without it). */
  protected readonly passkeys = signal(false);
  protected readonly passkeyBusy = signal(false);
  protected readonly passkeyError = signal<string | null>(null);

  constructor() {
    afterNextRender(() => this.passkeys.set(this.auth.passkeysSupported()));
  }

  protected async signInWithPasskey(): Promise<void> {
    this.passkeyError.set(null);
    this.passkeyBusy.set(true);
    try {
      await this.auth.loginWithPasskey();
      await this.router.navigateByUrl(
        safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')),
      );
    } catch (error) {
      if (!(error instanceof PasskeyCancelled)) this.passkeyError.set(authErrorMessage(error));
    } finally {
      this.passkeyBusy.set(false);
    }
  }
}
