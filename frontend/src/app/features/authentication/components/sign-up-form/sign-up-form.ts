import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { ApiError } from '../../../../core/api/api-error';
import { authErrorMessage } from '../../../../core/auth/auth-errors';
import { AuthService } from '../../../../core/auth/auth.service';
import { Button } from '../../../../shared/ui/button/button';
import { TextInput } from '../../../../shared/ui/input/input';

/** Group-level validator: runs on the whole group so it can compare two fields. */
function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const { password, confirmPassword } = group.value;
  return password === confirmPassword ? null : { passwordMismatch: true };
}

@Component({
  imports: [ReactiveFormsModule, Button, TextInput],
  selector: 'app-sign-up-form',
  templateUrl: './sign-up-form.html',
})
export class SignUpForm {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = this.fb.group(
    {
      name: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );

  protected readonly submitting = signal(false);
  /** Why the last attempt failed, unless it belongs to a field (email taken). */
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { name, email, password } = this.form.getRawValue();
    this.error.set(null);
    this.submitting.set(true);
    try {
      await this.auth.register({ name: name.trim(), email, password });
      await this.router.navigateByUrl('/home');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'email-taken') {
        // Shown under the email field; cleared as soon as the email changes.
        this.form.controls.email.setErrors({ taken: true });
        this.form.controls.email.markAsTouched();
      } else {
        this.error.set(authErrorMessage(error));
      }
    } finally {
      this.submitting.set(false);
    }
  }
}
