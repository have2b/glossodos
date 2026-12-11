import type { CourseRef, IsoDate } from './common';

/**
 * `GET /api/profile`. A part is null when its service didn't answer; `missing` names those services
 * (learner, catalog, progress, achievements, notifications, identity).
 */
export interface Profile {
  name: string;
  email: string | null;
  nativeLanguage: UiLanguage | null;
  pass: { number: string; since: IsoDate } | null;
  /** Enrolled lines, most recently practised first. */
  courses: CourseRef[] | null;
  stats: { streak: number | null; interchanges: number | null; totalXp: number | null };
  tickets: { items: Ticket[]; earned: number; total: number } | null;
  settings: Settings | null;
  signInMethods: SignInMethods | null;
  /** When the next reminder email is scheduled to go (ISO instant); null when none is. */
  nextReminder: string | null;
  missing: string[];
}

export const TICKET_CODES = [
  'first-station',
  'interchange-3',
  'early-train',
  'rush-hour',
  'night-line',
  'terminus',
  'word-collector',
  'perfect-run',
  'review-streak',
  'goal-week',
  'two-lines',
  'comeback',
] as const;
export type TicketCode = (typeof TICKET_CODES)[number];

/** An achievement. Its name and description are UI text, looked up by `code`; `icon` is a Lucide name. */
export interface Ticket {
  code: TicketCode;
  icon: string;
  /** ISO timestamp, or null while locked. */
  earnedAt: string | null;
}

export interface Passkey {
  /** Base64url credential id. */
  id: string;
  name: string | null;
  createdAt: string;
}

export interface SignInMethods {
  password: boolean;
  passkeys: Passkey[];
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

/** `GET /api/learner/me`: the learner row (404 until identity's sign-up event has arrived). */
export interface LearnerMe {
  userId: string;
  passNumber: string;
  displayName: string;
  nativeLanguage: UiLanguage;
  uiLanguage: UiLanguage;
  since: string;
  /** Finished or skipped the first-run flow (`/welcome`). */
  onboarded: boolean;
}
