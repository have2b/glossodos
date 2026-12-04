import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { authErrorMessage } from '../../../core/auth/auth-errors';
import { AuthService } from '../../../core/auth/auth.service';
import { Button } from '../../../shared/ui/button/button';
import { AUTH_FORM_WRAPPER } from '../auth-page-styles';
import { TextInput } from '../../../shared/ui/input/input';
import { AuthHero } from '../components/auth-hero/auth-hero';

/** `/auth/forgot`: asks for the email and sends a reset link (the answer never says if the account exists). */
@Component({
  imports: [ReactiveFormsModule, RouterLink, AuthHero, Button, TextInput],
  selector: 'app-forgot-password',
  host: { class: 'block h-full' },
  templateUrl: './forgot-password.html',
})
export class ForgotPassword {
  private readonly auth = inject(AuthService);

  protected readonly wrapper = AUTH_FORM_WRAPPER;
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The address the link went to, once sent. */
  protected readonly sentTo = signal<string | null>(null);

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { email } = this.form.getRawValue();
    this.error.set(null);
    this.submitting.set(true);
    try {
      await this.auth.forgotPassword(email);
      this.sentTo.set(email);
    } catch (error) {
      this.error.set(authErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }
}
