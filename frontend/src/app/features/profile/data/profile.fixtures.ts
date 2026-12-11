import { DE_A1, EN_B1 } from '../../../core/api/fixtures/courses.fixtures';
import type { Profile } from '../../../core/api/models';

/** The sample's Profile page, as `GET /api/profile` answers it. */
export const PROFILE_FIXTURE: Profile = {
  name: 'Long Vu Thanh',
  email: 'long@example.com',
  nativeLanguage: 'vi',
  pass: { number: '0412-2026', since: '2026-03-01' },
  courses: [DE_A1, EN_B1],
  stats: { streak: 12, interchanges: 3, totalXp: 2140 },
  tickets: {
    items: [
      { code: 'first-station', icon: 'train-front', earnedAt: '2026-03-02T07:10:00Z' },
      { code: 'interchange-3', icon: 'git-merge', earnedAt: '2026-10-18T19:02:00Z' },
      { code: 'early-train', icon: 'sunrise', earnedAt: '2026-05-09T06:40:00Z' },
      { code: 'rush-hour', icon: 'zap', earnedAt: '2026-07-21T20:15:00Z' },
      { code: 'night-line', icon: 'moon-star', earnedAt: '2026-04-11T21:30:00Z' },
      { code: 'terminus', icon: 'flag', earnedAt: null },
      { code: 'word-collector', icon: 'book-a', earnedAt: null },
      { code: 'perfect-run', icon: 'sparkles', earnedAt: '2026-03-04T18:00:00Z' },
      { code: 'review-streak', icon: 'layers', earnedAt: null },
      { code: 'goal-week', icon: 'target', earnedAt: null },
      { code: 'two-lines', icon: 'route', earnedAt: '2026-09-01T12:00:00Z' },
      { code: 'comeback', icon: 'undo-2', earnedAt: null },
    ],
    earned: 7,
    total: 12,
  },
  settings: {
    dailyGoalXp: 50,
    reminderEnabled: true,
    reminderTime: '19:30',
    timezone: 'Asia/Ho_Chi_Minh',
    newCardsPerDay: 10,
    uiLanguage: 'vi',
    soundEffects: true,
    showIpa: true,
    listeningExercises: false,
  },
  signInMethods: {
    password: true,
    passkeys: [{ id: 'cGFzc2tleS0x', name: 'MacBook', createdAt: '2026-03-01T10:00:00Z' }],
  },
  // 19:30 in Ho Chi Minh City.
  nextReminder: '2026-12-11T12:30:00Z',
  missing: [],
};
