import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import type { ShellData } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { ReviewService } from '../../features/review/data/review.service';
import { SHELL_FIXTURE } from './shell-data.fixtures';

export type { ShellData };

/**
 * What the shell shows about the learner. The name comes from the session and the review badge
 * from the review service (read on every navigation, not on a timer); streak and next level are
 * fixtures until phase 5 makes them live.
 */
@Injectable({ providedIn: 'root' })
export class ShellDataService {
  private readonly auth = inject(AuthService);
  private readonly review = inject(ReviewService);
  private readonly reviewDue = signal<number | null>(null);

  readonly data = computed<ShellData>(() => ({
    ...SHELL_FIXTURE,
    name: this.auth.user()?.name ?? '',
    reviewDue: this.reviewDue() ?? 0,
  }));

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

  /** Reads the counts again, e.g. after a review session or a lesson. */
  refresh(): void {
    if (this.auth.status() !== 'signed-in') return;
    this.review.summary().subscribe({
      next: (s) => this.reviewDue.set(s.dueReview + s.dueNew),
      // Keep the last count; the badge is a hint, not worth an error.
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
