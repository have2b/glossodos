import { DE_A1, EN_B1 } from '../../../core/api/fixtures/courses.fixtures';
import type { Profile } from '../../../core/api/models';

/** The sample's Profile page. */
export const PROFILE_FIXTURE: Profile = {
  name: 'Long Vu Thanh',
  email: 'long@example.com',
  speaks: 'Tiếng Việt',
  pass: { number: '0412-2026', since: '2026-03-01' },
  courses: [DE_A1, EN_B1],
  stats: { streak: 12, interchanges: 3, totalXp: 2140 },
  tickets: [
    { id: 'first-station', earnedAt: '2026-03-02' },
    { id: 'interchange-3', earnedAt: '2026-10-18' },
    { id: 'early-train', earnedAt: '2026-05-09' },
    { id: 'rush-hour', earnedAt: '2026-07-21' },
    { id: 'night-line', earnedAt: '2026-04-11' },
    { id: 'terminus', earnedAt: null },
  ],
  ticketCount: 12,
  settings: {
    dailyGoal: 50,
    reminder: '19:30',
    newCardsPerDay: 10,
    sound: true,
    showIpa: true,
    listening: false,
  },
  signInMethods: ['password', 'passkey'],
};
