import { TestBed } from '@angular/core/testing';
import { BarChart, BarDatum } from './bar-chart';

describe('BarChart', () => {
  const week: BarDatum[] = [
    { label: 'Mon', value: 52, previous: 64 },
    { label: 'Tue', value: 30, previous: 38 },
    { label: 'Wed', value: 0, previous: 72 },
  ];

  function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(BarChart);
    fixture.componentRef.setInput('label', 'XP per day this week');
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const texts = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('text')).map((t) => t.textContent?.trim());

  it('draws a labelled image with a rounded scale, goal line and today', () => {
    const el = render({ data: week.map(({ previous, ...d }) => d), goal: 50, today: 1 });
    const svg = el.querySelector('svg')!;

    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('XP per day this week');
    // Largest value 52 → top of scale 60, middle 30.
    expect(texts(el)).toEqual(
      expect.arrayContaining(['0', '30', '60', 'Goal 50', 'Mon', 'Today', 'Wed', '52']),
    );
    expect(el.querySelector('[stroke-dasharray]')).toBeTruthy();
    // No bar for a zero value; today's bar is orange.
    const bars = Array.from(el.querySelectorAll('rect'));
    expect(bars.length).toBe(2);
    expect(bars[1].getAttribute('class')).toContain('fill-accent');
    // No comparison, so no legend.
    expect(el.querySelector('div')).toBeNull();
  });

  it('draws the comparison series behind, with a legend', () => {
    const el = render({ data: week, seriesLabel: 'This week', previousLabel: 'Last week' });
    const rects = Array.from(el.querySelectorAll('rect'));

    // 3 previous bars + 2 current bars, each current bar narrower than the one behind it.
    expect(rects.filter((r) => r.getAttribute('class')?.includes('fill-soft')).length).toBe(3);
    expect(rects.length).toBe(5);
    expect(Number(rects[1].getAttribute('width'))).toBeLessThan(
      Number(rects[0].getAttribute('width')),
    );
    expect(el.querySelector('div')?.textContent).toContain('Last week');
    // Largest value 72 → 80.
    expect(texts(el)).toContain('80');
  });

  it('honours an explicit max and keeps bars inside it', () => {
    const el = render({ data: [{ label: 'Mon', value: 500 }], max: 100, height: 150 });
    const bar = el.querySelector('rect')!;

    expect(texts(el)).toContain('100');
    expect(Number(bar.getAttribute('y'))).toBeCloseTo(18);
  });
});
