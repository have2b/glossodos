import { TestBed } from '@angular/core/testing';
import { LINES_FIXTURE } from '../data/lines.fixtures';
import { LineSummary, formatTime } from './line-summary';

describe('LineSummary', () => {
  it('shows stations, interchanges, stops to the next level and time', () => {
    const fixture = TestBed.createComponent(LineSummary);
    fixture.componentRef.setInput('summary', LINES_FIXTURE['de-a1'].summary);
    fixture.detectChanges();

    const tiles = Array.from((fixture.nativeElement as HTMLElement).children).map((t) =>
      Array.from(t.children, (c) => c.textContent?.trim()).join(' '),
    );
    expect(tiles).toEqual([
      '24 / 40 stations',
      '2 / 4 interchanges',
      '16 stops to A2',
      '11h 05m on this line',
    ]);
  });

  it('shows a dash until the time is known', () => {
    expect(formatTime(null)).toBe('—');
    expect(formatTime(59 * 60)).toBe('0h 59m');
  });
});
