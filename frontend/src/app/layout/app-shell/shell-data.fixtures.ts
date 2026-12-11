import { DE_A1 } from '../../core/api/fixtures/courses.fixtures';
import type { ShellData } from '../../core/api/models';

/** The sample's values, as `GET /api/shell` answers them. */
export const SHELL_FIXTURE: ShellData = {
  name: 'Long Vu Thanh',
  streakDays: 12,
  reviewDue: 24,
  nextLevel: { level: 'A2', stops: 16, course: DE_A1 },
  newTickets: [],
  missing: [],
};
