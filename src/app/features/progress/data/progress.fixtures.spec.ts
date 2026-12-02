import { PROGRESS_FIXTURE, sampleHeatmap } from './progress.fixtures';

describe('progress fixtures', () => {
  it('builds the sample heatmap: 26 full weeks of levels 0–4, the same every time', () => {
    const levels = sampleHeatmap(26);

    expect(levels.length).toBe(182);
    expect(levels.every((l) => l >= 0 && l <= 4)).toBe(true);
    expect(sampleHeatmap(26)).toEqual(levels);
    // Today is active; the rest of this week is still empty.
    expect(levels.slice(-5)).toEqual([3, 0, 0, 0, 0]);
  });

  it('has this week and last week for every day, Monday first', () => {
    const days = PROGRESS_FIXTURE.xp!.days;

    expect(days.map((d) => d.date)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(days.every((d) => d.previous != null)).toBe(true);
  });
});
