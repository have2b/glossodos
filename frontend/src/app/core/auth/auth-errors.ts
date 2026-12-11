import { ApiError } from '../api/api-error';

/**
 * The message to show under an auth form for a failed call. The gateway and identity send a `code`
 * (see backend ErrorCodes); anything unexpected falls back to the error's own localized message.
 */
export function authErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return $localize`:@@auth.error.unknown:That didn’t work. Try again.`;
  }

  switch (error.code) {
    case 'invalid-credentials':
      return $localize`:@@auth.error.invalidCredentials:Email or password is wrong.`;
    case 'locked-out': {
      const minutes = minutesFrom(error.retryAfter);
      return $localize`:@@auth.error.lockedOut:Too many wrong passwords. Try again in ${minutes}:minutes: min.`;
    }
    case 'rate-limited': {
      const minutes = minutesFrom(error.retryAfter);
      return $localize`:@@auth.error.rateLimited:Too many attempts. Try again in ${minutes}:minutes: min.`;
    }
    case 'email-taken':
      return $localize`:@@auth.error.emailTaken:This email already has an account. Sign in instead.`;
    case 'invalid-passkey':
    case 'passkey-state-expired':
      return $localize`:@@auth.error.passkey:That passkey didn’t work. Try again or use your password.`;
    case 'invalid-reset-token':
      return $localize`:@@auth.error.resetToken:This reset link is invalid or has expired. Ask for a new one.`;
    case 'not-allowed':
      return $localize`:@@auth.error.notAllowed:This account can’t sign in right now.`;
    case 'reauth-required':
      return $localize`:@@auth.error.reauthRequired:For your safety, confirm it’s you first.`;
    case 'last-method':
      return $localize`:@@auth.error.lastMethod:This is your only way to sign in. Add another one before removing it.`;
    case 'no-passkey':
      return $localize`:@@auth.error.noPasskey:That passkey is already gone.`;
  }

  if (error.kind === 'validation' && Object.keys(error.fieldErrors).length > 0) {
    return Object.values(error.fieldErrors).flat().join(' ');
  }
  return error.message;
}

/** Seconds → whole minutes, at least 1. */
function minutesFrom(seconds: number | null): number {
  return Math.max(1, Math.ceil((seconds ?? 60) / 60));
}
