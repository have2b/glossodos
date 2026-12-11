import type { CefrLevel, CourseRef } from './common';

/** `GET /api/shell`. A part is null when its service didn't answer; `missing` names those services. */
export interface ShellData {
  /** Learner's display name. */
  name: string;
  /** Days in a row with practice. */
  streakDays: number | null;
  /** Review cards due now (badge on the Review nav item). */
  reviewDue: number | null;
  /** The "next level ticket" in the side nav, for the most recently practised line. */
  nextLevel: { level: CefrLevel; stops: number; course: CourseRef } | null;
  missing: string[];
}
