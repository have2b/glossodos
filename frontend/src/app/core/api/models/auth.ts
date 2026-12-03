/** `GET /api/auth/me`, and the answer to sign-in / sign-up. */
export interface Me {
  id: string;
  name: string;
  email: string;
  /** `vi`, `en` or `de`. */
  uiLanguage: string;
  nativeLanguage: string;
}

/** WebAuthn options from the server, plus the ceremony state to send back with the credential. */
export interface PasskeyOptions<T> {
  options: T;
  state: string;
}

/** `GET /api/auth/methods` (Profile, phase 6). */
export interface SignInMethods {
  password: boolean;
  passkeys: { id: string; name: string | null; createdAt: string }[];
  providers: string[];
}
