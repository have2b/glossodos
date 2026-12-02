import type { CefrLevel } from './common';

/** `GET /api/shell` (phase 5). */
export interface ShellData {
  /** Learner's display name. */
  name: string;
  /** Days in a row with practice. */
  streakDays: number;
  /** Review cards due now (badge on the Review nav item). */
  reviewDue: number;
  /** The "next level ticket" in the side nav. */
  nextLevel: {
    level: CefrLevel;
    stops: number;
    /** Course name, in the target language (e.g. "Deutsch · Linie A1"). */
    course: string;
  };
}
