import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { authErrorMessage } from '../../../core/auth/auth-errors';
import { AuthService } from '../../../core/auth/auth.service';
import { Button } from '../../../shared/ui/button/button';
import { AUTH_FORM_WRAPPER } from '../auth-page-styles';
import { TextInput } from '../../../shared/ui/input/input';
import { AuthHero } from '../components/auth-hero/auth-hero';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const { password, confirmPassword } = group.value;
  return password === confirmPassword ? null : { passwordMismatch: true };
}

/** `/auth/reset?email=…&token=…`, the link from the reset email: choose a new password. */
@Component({
  imports: [ReactiveFormsModule, RouterLink, AuthHero, Button, TextInput],
  selector: 'app-reset-password',
  host: { class: 'block h-full' },
  templateUrl: './reset-password.html',
})
export class ResetPassword {
  private readonly auth = inject(AuthService);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly email = this.params.get('email') ?? '';
  private readonly token = this.params.get('token') ?? '';
  /** A link without email or token can't work; say so instead of showing the form. */
  protected readonly validLink = this.email !== '' && this.token !== '';

  protected readonly wrapper = AUTH_FORM_WRAPPER;
  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal(false);

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.error.set(null);
    this.submitting.set(true);
    try {
      await this.auth.resetPassword(this.email, this.token, this.form.getRawValue().password);
      this.done.set(true);
    } catch (error) {
      this.error.set(authErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }
}
