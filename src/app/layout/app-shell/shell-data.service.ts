import { Injectable, computed, signal } from '@angular/core';
import type { ShellData } from '../../core/api/models';
import { SHELL_FIXTURE } from './shell-data.fixtures';

export type { ShellData };

/**
 * What the shell shows about the learner. Returns fixtures until phase 5 makes it live.
 */
@Injectable({ providedIn: 'root' })
export class ShellDataService {
  private readonly _data = signal<ShellData>(SHELL_FIXTURE);
  readonly data = this._data.asReadonly();

  /** "Long Vu Thanh" → "LT": first letters of the first and last name. */
  readonly initials = computed(() => initials(this._data().name));
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
  return (first + last).toUpperCase();
}
