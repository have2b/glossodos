import type { CourseRef, IsoDate } from './common';

/** `GET /api/profile` (phase 6). */
export interface Profile {
  name: string;
  email: string;
  /** Native language, in that language: "Tiếng Việt". */
  speaks: string;
  pass: { number: string; since: IsoDate };
  courses: CourseRef[];
  stats: { streak: number; interchanges: number; totalXp: number };
  tickets: Ticket[];
  /** Ticket definitions in total, earned or not. */
  ticketCount: number;
  settings: Settings;
  signInMethods: ('password' | 'passkey' | 'google' | 'apple')[];
}

/** An achievement. Its name and description are UI text, looked up by `id`. */
export interface Ticket {
  id: 'first-station' | 'interchange-3' | 'early-train' | 'rush-hour' | 'night-line' | 'terminus';
  earnedAt: IsoDate | null;
}

/** `GET` / `PATCH /api/learner/me/settings` (phase 6). */
export interface Settings {
  dailyGoal: 10 | 30 | 50 | 80;
  /** Local time, `HH:mm`, or null for no reminder. */
  reminder: string | null;
  newCardsPerDay: 5 | 10 | 20;
  sound: boolean;
  showIpa: boolean;
  listening: boolean;
}
