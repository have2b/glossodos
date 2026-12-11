import { localDate, todayIso, weekdays } from './dates';

describe('dates', () => {
  it('reads an ISO date as local midnight', () => {
    const d = localDate('2026-12-01');

    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 1, 0]);
    expect(localDate('2026-12-01T23:30:00Z').getDate()).toBe(1);
  });

  it('names weekdays in the locale', () => {
    expect(weekdays(['2026-11-30', '2026-12-01'], 'en')).toEqual(['Mon', 'Tue']);
    expect(weekdays(['2026-11-30'], 'de', 'narrow')).toEqual(['M']);
  });

  it('writes today as a local ISO date', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
