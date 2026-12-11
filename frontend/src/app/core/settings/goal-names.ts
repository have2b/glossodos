import type { DailyGoalXp } from '../api/models';

/** Names of the daily goals, as Profile and the first-run flow show them. */
export const GOAL_NAMES: Record<DailyGoalXp, string> = {
  10: $localize`:@@settings.goal.casual:Casual`,
  30: $localize`:@@settings.goal.regular:Regular`,
  50: $localize`:@@settings.goal.serious:Serious`,
  80: $localize`:@@settings.goal.intense:Intense`,
};
