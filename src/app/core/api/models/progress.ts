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

/** `GET /api/progress` (phase 5). Each part is null when its service didn't answer in time. */
export interface ProgressData {
  tiles: {
    streak: number;
    bestStreak: number;
    words: number;
    wordsThisWeek: number;
    seconds: number;
    since: IsoDate;
    /** 0–100. */
    accuracy: number;
    /** Percentage points vs the previous 30 days. */
    accuracyChange: number;
  } | null;
  xp: { goal: number; days: XpDay[] } | null;
  levels: LevelLine[] | null;
  heatmap: { weeks: number; levels: (0 | 1 | 2 | 3 | 4)[]; activeDays: number } | null;
  skills: { course: CourseRef; scores: Record<SkillKind, number> } | null;
  /** The sentence under the skills, as a code; the page writes the localized text. */
  insight: { kind: 'slowestSkill'; skill: SkillKind; upcomingStations: number } | null;
}

/** One course on the CEFR level line. */
export interface LevelLine {
  course: CourseRef;
  level: CefrLevel;
  /** 0–100, progress from `level` to the next level. */
  percentToNext: number;
}
