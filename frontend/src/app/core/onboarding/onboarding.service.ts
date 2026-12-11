import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../api/api-error';
import { API_BASE_URL } from '../api/api-base-url';
import type { DailyGoalXp, LearnerMe, UiLanguage } from '../api/models';
import { AuthService } from '../auth/auth.service';

/** How often, and how far apart, `finish` retries while the learner row is still being created. */
export const LEARNER_WAIT = { tries: 20, ms: 500 } as const;

/**
 * The first-run flow (`/welcome`): whether the learner has been through it, and the calls it makes.
 * The answer is kept per user for the tab's lifetime, so the guard asks the server once.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly auth = inject(AuthService);

  private known: { user: string; onboarded: boolean } | null = null;

  /**
   * True once the learner finished or skipped `/welcome`. A brand-new account has no learner row for a
   * moment (identity's event is on its way): that counts as not onboarded. Any other failure counts as
   * onboarded, so a slow or sleeping backend never locks someone out of the app.
   */
  async onboarded(): Promise<boolean> {
    const user = this.auth.user()?.id ?? '';
    if (this.known?.user === user) return this.known.onboarded;
    try {
      const me = await firstValueFrom(this.http.get<LearnerMe>(`${this.base}/learner/me`));
      this.known = { user, onboarded: me.onboarded };
      return me.onboarded;
    } catch (error) {
      return !(error instanceof ApiError && error.kind === 'not-found');
    }
  }

  /** Saves the answers of the first steps. Waits for the learner row if sign-up just happened. */
  async saveChoices(nativeLanguage: UiLanguage, dailyGoalXp: DailyGoalXp): Promise<void> {
    await this.whenLearner(() =>
      this.http.patch(`${this.base}/learner/me/profile`, { nativeLanguage }),
    );
    await firstValueFrom(
      this.http.patch(`${this.base}/learner/me/settings`, {
        dailyGoalXp,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    );
  }

  /** Follows a line (already following it is fine). */
  async enroll(courseId: string): Promise<void> {
    await firstValueFrom(this.http.post(`${this.base}/learner/me/enrollments`, { courseId }));
  }

  /** The flow is done (or skipped): the app stops sending the learner to `/welcome`. */
  async finish(): Promise<void> {
    await this.whenLearner(() => this.http.post(`${this.base}/learner/me/onboarding`, {}));
    this.known = { user: this.auth.user()?.id ?? '', onboarded: true };
  }

  /** Runs `call`, retrying while learner answers 404 (its row is created from an event). */
  private async whenLearner(call: () => ReturnType<HttpClient['post']>): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await firstValueFrom(call());
        return;
      } catch (error) {
        const missing = error instanceof ApiError && error.kind === 'not-found';
        if (!missing || attempt >= LEARNER_WAIT.tries) throw error;
        await new Promise((resolve) => setTimeout(resolve, LEARNER_WAIT.ms));
      }
    }
  }
}
