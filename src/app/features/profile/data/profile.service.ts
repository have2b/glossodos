import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import type { Profile, Settings } from '../../../core/api/models';
import { PROFILE_FIXTURE } from './profile.fixtures';

/**
 * Data for the Profile page. Returns fixtures until phase 6
 * (`GET /api/profile`, `PATCH /api/learner/me/settings`). Settings changes last until reload.
 */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  private settings: Settings = { ...PROFILE_FIXTURE.settings };

  profile(): Observable<Profile> {
    return of({ ...PROFILE_FIXTURE, settings: { ...this.settings } });
  }

  /** Saves the changed settings and returns all of them, as the PATCH will. */
  updateSettings(changes: Partial<Settings>): Observable<Settings> {
    this.settings = { ...this.settings, ...changes };
    return of({ ...this.settings });
  }
}
