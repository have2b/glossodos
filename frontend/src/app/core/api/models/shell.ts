import type { CefrLevel, CourseRef } from './common';
import type { TicketCode } from './profile';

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
  /** Tickets earned but not shown yet: the shell toasts them, then marks them seen. */
  newTickets: { code: TicketCode; icon: string }[] | null;
  missing: string[];
}
