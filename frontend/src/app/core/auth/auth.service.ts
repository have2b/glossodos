import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, LOCALE_ID, PLATFORM_ID, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../api/api-base-url';
import { ApiError } from '../api/api-error';
import type { Me, PasskeyOptions } from '../api/models';

export type AuthStatus = 'unknown' | 'signed-in' | 'signed-out';

export interface RegisterData {
  name: string;
  email: string;
  password: string;
}

/** Thrown when the user closes the browser's passkey dialog: not an error worth showing. */
export class PasskeyCancelled extends Error {
  override readonly name = 'PasskeyCancelled';
}

/**
 * The signed-in user. The session itself is an HttpOnly cookie the gateway sets; this service only
 * knows who the cookie belongs to (`GET /api/auth/me`) and calls the auth endpoints.
 *
 * The first `/me` runs in the browser only: on the server there is no cookie (user pages render in
 * the browser), so `status` stays `unknown` there.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly base = `${inject(API_BASE_URL)}/auth`;
  /** 'en-US' → 'en'. */
  private readonly language = inject(LOCALE_ID).split('-')[0];
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _user = signal<Me | null>(null);
  private readonly _status = signal<AuthStatus>('unknown');
  readonly user = this._user.asReadonly();
  readonly status = this._status.asReadonly();

  private loading: Promise<void> | null = null;

  /** Starts loading the session (once). Called at startup and by the guards. */
  load(): Promise<void> {
    if (!this.isBrowser) return Promise.resolve();
    this.loading ??= this.fetchMe();
    return this.loading;
  }

  /** The session state, waiting for the first `/me` if needed. Always `unknown` on the server. */
  async whenKnown(): Promise<AuthStatus> {
    await this.load();
    return this._status();
  }

  async login(email: string, password: string, remember: boolean): Promise<Me> {
    return this.signedIn(await this.post<Me>('/login', { email, password, remember }));
  }

  async register(data: RegisterData): Promise<Me> {
    return this.signedIn(
      await this.post<Me>('/register', {
        email: data.email,
        password: data.password,
        displayName: data.name,
        // The account starts in the language the user is reading; editable in Profile (phase 6).
        uiLanguage: this.language,
        nativeLanguage: this.language,
      }),
    );
  }

  async logout(): Promise<void> {
    try {
      await this.post<void>('/logout', {});
    } finally {
      this.setUser(null);
      await this.router.navigateByUrl('/auth');
    }
  }

  /** Whether this browser can use passkeys with the JSON helpers we rely on. */
  passkeysSupported(): boolean {
    return (
      this.isBrowser &&
      typeof PublicKeyCredential !== 'undefined' &&
      typeof PublicKeyCredential.parseRequestOptionsFromJSON === 'function'
    );
  }

  async loginWithPasskey(): Promise<Me> {
    const { options, state } = await this.post<
      PasskeyOptions<PublicKeyCredentialRequestOptionsJSON>
    >('/passkey/login/options', {});
    const credential = await this.webAuthn(() =>
      navigator.credentials.get({
        publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
      }),
    );
    return this.signedIn(
      await this.post<Me>('/passkey/login', {
        credential: credential.toJSON(),
        state,
        remember: true,
      }),
    );
  }

  /** Adds a passkey to the signed-in account. */
  async addPasskey(name?: string): Promise<void> {
    const { options, state } = await this.post<
      PasskeyOptions<PublicKeyCredentialCreationOptionsJSON>
    >('/passkey/register/options', {});
    const credential = await this.webAuthn(() =>
      navigator.credentials.create({
        publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
      }),
    );
    await this.post<void>('/passkey/register', { credential: credential.toJSON(), state, name });
  }

  forgotPassword(email: string): Promise<void> {
    return this.post<void>('/password/forgot', { email });
  }

  resetPassword(email: string, token: string, password: string): Promise<void> {
    return this.post<void>('/password/reset', { email, token, password });
  }

  /** Called by the API interceptor when a request got 401: the session is gone. */
  sessionEnded(): void {
    this.setUser(null);
  }

  private async fetchMe(): Promise<void> {
    try {
      this.setUser(await firstValueFrom(this.http.get<Me>(`${this.base}/me`)));
    } catch (error) {
      // 401: not signed in. Anything else (gateway down): treat as signed out; signing in still works.
      if (!(error instanceof ApiError)) console.error('Loading the session failed', error);
      this.setUser(null);
    }
  }

  private signedIn(me: Me): Me {
    this.setUser(me);
    return me;
  }

  private setUser(user: Me | null): void {
    this._user.set(user);
    this._status.set(user ? 'signed-in' : 'signed-out');
  }

  private post<T>(path: string, body: unknown): Promise<T> {
    return firstValueFrom(this.http.post<T>(`${this.base}${path}`, body));
  }

  /** Runs a WebAuthn call; the user closing the dialog becomes `PasskeyCancelled`. */
  private async webAuthn(call: () => Promise<Credential | null>): Promise<PublicKeyCredential> {
    try {
      const credential = await call();
      if (!credential) throw new PasskeyCancelled();
      return credential as PublicKeyCredential;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        throw new PasskeyCancelled();
      }
      throw error;
    }
  }
}
