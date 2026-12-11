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

/** `GET` / `PATCH /api/learner/me/settings`. A PATCH sends only the fields to change. */
export interface Settings {
  dailyGoalXp: DailyGoalXp;
  reminderEnabled: boolean;
  /** Local time of the daily reminder, `HH:mm`. */
  reminderTime: string;
  /** IANA zone the learner's days are counted in; the app keeps it in step with the browser. */
  timezone: string;
  newCardsPerDay: NewCardsPerDay;
  /** The language of emails; the app keeps it in step with the build in use. */
  uiLanguage: UiLanguage;
  soundEffects: boolean;
  showIpa: boolean;
  listeningExercises: boolean;
}

/** Casual, Regular, Serious, Intense. */
export const DAILY_GOALS = [10, 30, 50, 80] as const;
export type DailyGoalXp = (typeof DAILY_GOALS)[number];

export const NEW_CARDS_PER_DAY = [5, 10, 20] as const;
export type NewCardsPerDay = (typeof NEW_CARDS_PER_DAY)[number];

export type UiLanguage = 'vi' | 'en' | 'de';
