import { Injectable, computed, inject } from '@angular/core';
import type { ShellData } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { SHELL_FIXTURE } from './shell-data.fixtures';

export type { ShellData };

/**
 * What the shell shows about the learner. The name comes from the session; streak, review count
 * and next level are fixtures until phase 5 makes them live.
 */
@Injectable({ providedIn: 'root' })
export class ShellDataService {
  private readonly user = inject(AuthService).user;

  readonly data = computed<ShellData>(() => ({
    ...SHELL_FIXTURE,
    name: this.user()?.name ?? '',
  }));

  /** "Long Vu Thanh" → "LT": first letters of the first and last name. */
  readonly initials = computed(() => initials(this.data().name));
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
  return (first + last).toUpperCase();
}
