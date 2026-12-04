import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideEye, LucideEyeOff, LucideLogIn } from '@lucide/angular';
import { authErrorMessage } from '../../../../core/auth/auth-errors';
import { AuthService } from '../../../../core/auth/auth.service';
import { safeReturnUrl } from '../../../../core/auth/return-url';
import { Button } from '../../../../shared/ui/button/button';
import { TextInput } from '../../../../shared/ui/input/input';

@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Button,
    TextInput,
    LucideEye,
    LucideEyeOff,
    LucideLogIn,
  ],
  selector: 'app-sign-in-form',
  templateUrl: './sign-in-form.html',
})
export class SignInForm {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    remember: [true],
  });

  protected readonly showPassword = signal(false);
  protected readonly showPasswordLabel = $localize`:@@signIn.showPassword:Show password`;
  protected readonly hidePasswordLabel = $localize`:@@signIn.hidePassword:Hide password`;
  protected readonly submitting = signal(false);
  /** Why the last attempt failed, from the server. */
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      // Reveal every error message at once instead of waiting for the user to touch each field.
      this.form.markAllAsTouched();
      return;
    }

    const { email, password, remember } = this.form.getRawValue();
    this.error.set(null);
    this.submitting.set(true);
    try {
      await this.auth.login(email, password, remember);
      await this.router.navigateByUrl(
        safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')),
      );
    } catch (error) {
      this.error.set(authErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }
}
