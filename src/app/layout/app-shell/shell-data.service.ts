import { Injectable, computed, signal } from '@angular/core';
import { SHELL_FIXTURE } from './shell-data.fixtures';

export interface ShellData {
  /** Learner's display name. */
  name: string;
  /** Days in a row with practice. */
  streakDays: number;
  /** Review cards due now (badge on the Review nav item). */
  reviewDue: number;
  /** The "next level ticket" in the side nav. */
  nextLevel: {
    level: string;
    stops: number;
    /** Course name, in the target language (e.g. "Deutsch · Linie A1"). */
    course: string;
  };
}

/**
 * What the shell shows about the learner. Returns fixtures until phase 5 makes it live.
 */
@Injectable({ providedIn: 'root' })
export class ShellDataService {
  private readonly _data = signal<ShellData>(SHELL_FIXTURE);
  readonly data = this._data.asReadonly();

  /** "Linh Trần" → "LT": first letters of the first and last name. */
  readonly initials = computed(() => initials(this._data().name));
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
  return (first + last).toUpperCase();
}
