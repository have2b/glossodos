import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import type { Profile } from '../../../core/api/models';
import { browserTimeZone } from '../../../core/time/time-zone';

/**
 * The Profile page's data (`GET /api/profile`) and the account's changes: sign-in methods
 * (`/api/auth/methods/**`) and deleting the account. Settings go through `SettingsStore`.
 */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  profile(): Observable<Profile> {
    const params = new HttpParams().set('timezone', browserTimeZone());
    return this.http.get<Profile>(`${this.base}/profile`, { params });
  }

  renamePasskey(id: string, name: string): Promise<void> {
    return this.send('PATCH', `/auth/methods/passkeys/${encodeURIComponent(id)}`, { name });
  }

  /** Needs a recent sign-in (`reauth-required`) and another way in (`last-method`). */
  removePasskey(id: string): Promise<void> {
    return this.send('DELETE', `/auth/methods/passkeys/${encodeURIComponent(id)}`);
  }

  /** Changes the password with the current one, or sets a first one (needs a recent sign-in). */
  setPassword(newPassword: string, currentPassword?: string): Promise<void> {
    return this.send('PUT', '/auth/methods/password', { currentPassword, newPassword });
  }

  removePassword(): Promise<void> {
    return this.send('DELETE', '/auth/methods/password');
  }

  /** Needs a recent sign-in (`reauth-required`). The gateway ends the session too. */
  deleteAccount(): Promise<void> {
    return this.send('DELETE', '/auth/account');
  }

  /** Marks tickets as shown, so they aren't toasted again. */
  ticketsSeen(codes: string[]): Promise<void> {
    return this.send('POST', '/achievements/me/tickets/seen', { codes });
  }

  private send(method: string, path: string, body?: unknown): Promise<void> {
    return firstValueFrom(this.http.request<void>(method, `${this.base}${path}`, { body }));
  }
}
