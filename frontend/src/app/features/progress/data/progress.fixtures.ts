import { DE_A1, EN_B1 } from '../../../core/api/fixtures/courses.fixtures';
import type { ProgressData } from '../../../core/api/models';

type HeatLevel = 0 | 1 | 2 | 3 | 4;

/**
 * The sample's heatmap: 26 weeks of levels from a seeded generator, so it is the same every time.
 * The last days are today (level 3) and the rest of this week (0).
 */
export function sampleHeatmap(weeks = 26): HeatLevel[] {
  const days = weeks * 7;
  let seed = 7;
  const random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  return Array.from({ length: days }, (_, i): HeatLevel => {
    const r = random();
    if (i > days - 6) return i > days - 5 ? 0 : 3;
    return r < 0.22 ? 0 : r < 0.45 ? 1 : r < 0.7 ? 2 : r < 0.92 ? 3 : 4;
  });
}

/** XP this week (Mon–Sun) and the same days last week. */
const THIS_WEEK = [52, 30, 0, 0, 0, 0, 0];
const LAST_WEEK = [64, 38, 55, 20, 72, 41, 50];

/** The sample's Progress page, on Tuesday 1 December 2026. */
export const PROGRESS_FIXTURE: ProgressData = {
  tiles: {
    streak: 12,
    bestStreak: 31,
    words: 486,
    wordsThisWeek: 38,
    seconds: 14 * 3600 + 20 * 60,
    since: '2026-03-01',
    accuracy: 87,
    accuracyChange: 4,
  },
  xp: {
    goal: 50,
    days: THIS_WEEK.map((xp, i) => ({
      date: `2026-${i === 0 ? '11-30' : `12-0${i}`}`,
      xp,
      previous: LAST_WEEK[i],
    })),
  },
  levels: [
    { course: DE_A1, level: 'A1', nextLevel: 'A2', percentToNext: 60 },
    { course: EN_B1, level: 'B1', nextLevel: 'B2', percentToNext: 18 },
  ],
  heatmap: { weeks: 26, levels: sampleHeatmap(26), activeDays: 142 },
  skills: { course: DE_A1, scores: { listening: 72, reading: 81, speaking: 46, writing: 58 } },
  insight: { kind: 'slowestSkill', skill: 'speaking' },
  missing: [],
};
