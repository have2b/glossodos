import type { CefrLevel, CourseRef, IsoDate, SkillKind } from './common';

/** XP on one day, with the same weekday of the previous period when comparing. */
export interface XpDay {
  date: IsoDate;
  xp: number;
  previous?: number;
}

/** A day in the daily-goal week row. */
export interface WeekDay {
  date: IsoDate;
  state: 'done' | 'today' | 'future' | 'missed';
}

/**
 * `GET /api/progress?range=week|month`. Each part is null when its service didn't answer in time
 * (`missing` names those); a tile is null when its service didn't answer or there is nothing yet.
 */
export interface ProgressData {
  tiles: {
    streak: number | null;
    bestStreak: number | null;
    words: number | null;
    wordsThisWeek: number | null;
    seconds: number | null;
    /** The first day with practice. */
    since: IsoDate | null;
    /** 0–100, last 30 days; null before any answer. */
    accuracy: number | null;
    /** Percentage points vs the 30 days before. */
    accuracyChange: number | null;
  };
  xp: { goal: number; days: XpDay[] } | null;
  levels: LevelLine[] | null;
  heatmap: { weeks: number; levels: (0 | 1 | 2 | 3 | 4)[]; activeDays: number } | null;
  /** 0–100 per skill of the active line; null before any answer in that skill. */
  skills: { course: CourseRef; scores: Record<SkillKind, number | null> } | null;
  /** The sentence under the skills, as a code; the page writes the localized text. */
  insight: { kind: 'slowestSkill'; skill: SkillKind } | null;
  missing: string[];
}

/** One course on the CEFR level line. */
export interface LevelLine {
  course: CourseRef;
  level: CefrLevel;
  nextLevel: CefrLevel | null;
  /** 0–100, progress from `level` to the next level. */
  percentToNext: number;
}
