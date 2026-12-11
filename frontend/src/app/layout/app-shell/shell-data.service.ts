import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { API_BASE_URL } from '../../core/api/api-base-url';
import type { ShellData } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { browserTimeZone } from '../../core/time/time-zone';

export type { ShellData };

/** What the shell draws: counts default to 0, the next-level ticket is hidden until known. */
export interface Shell {
  name: string;
  streakDays: number;
  reviewDue: number;
  nextLevel: ShellData['nextLevel'];
  /** Tickets earned but not shown yet (the ticket toast shows them, then marks them seen). */
  newTickets: NonNullable<ShellData['newTickets']>;
}

/**
 * What the shell shows about the learner, from the gateway's `GET /api/shell`. Read on every
 * navigation and after a lesson or a review (`refresh()`), never on a timer: a timer would keep
 * the free-tier backend awake.
 */
/** When `refreshAfterEvents` reads again: the event consumers usually catch up within a second or two. */
export const EVENT_LAG_MS = [2000, 6000];

@Injectable({ providedIn: 'root' })
export class ShellDataService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly remote = signal<ShellData | null>(null);
  private request?: Subscription;
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private later: ReturnType<typeof setTimeout>[] = [];

  readonly data = computed<Shell>(() => {
    const remote = this.remote();
    return {
      // The session's name shows at once; learner's (which can change in Profile) once loaded.
      name: remote?.name || this.auth.user()?.name || '',
      streakDays: remote?.streakDays ?? 0,
      reviewDue: remote?.reviewDue ?? 0,
      nextLevel: remote?.nextLevel ?? null,
      newTickets: remote?.newTickets ?? [],
    };
  });

  /** "Long Vu Thanh" → "LT": first letters of the first and last name. */
  readonly initials = computed(() => initials(this.data().name));

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.refresh());
  }

  /** Marks tickets as shown, so they aren't toasted again. A failure means they show once more later. */
  ticketsSeen(codes: string[]): void {
    this.http
      .post(`${this.base}/achievements/me/tickets/seen`, { codes })
      .subscribe({ error: () => undefined });
  }

  /**
   * After a lesson or a review: reads now, and twice more over the next seconds. The streak and the
   * review count change when progress and review handle the session's event, a moment later.
   */
  refreshAfterEvents(): void {
    this.refresh();
    this.later.forEach(clearTimeout);
    if (!this.browser) return;
    this.later = EVENT_LAG_MS.map((ms) => setTimeout(() => this.refresh(), ms));
  }

  /** Reads the counts again, e.g. after a review session or a lesson. */
  refresh(): void {
    if (this.auth.status() !== 'signed-in') return;
    // The latest call wins: an older answer could miss what just happened.
    this.request?.unsubscribe();
    const params = new HttpParams().set('timezone', browserTimeZone());
    this.request = this.http.get<ShellData>(`${this.base}/shell`, { params }).subscribe({
      next: (shell) => {
        // A part whose service didn't answer keeps its last value rather than dropping to 0.
        const last = this.remote();
        const down = (...services: string[]) => services.some((s) => shell.missing.includes(s));
        this.remote.set({
          ...shell,
          streakDays: down('progress') ? (last?.streakDays ?? null) : shell.streakDays,
          reviewDue: down('review') ? (last?.reviewDue ?? null) : shell.reviewDue,
          nextLevel: down('learner', 'catalog') ? (last?.nextLevel ?? null) : shell.nextLevel,
        });
      },
      // Keep the last values; the shell's counts are hints, not worth an error.
      error: () => undefined,
    });
  }
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
  return (first + last).toUpperCase();
}
