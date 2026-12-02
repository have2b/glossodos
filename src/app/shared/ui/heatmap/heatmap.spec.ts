import { TestBed } from '@angular/core/testing';
import { HeatLevel, Heatmap } from './heatmap';

describe('Heatmap', () => {
  it('draws one cell per day colored by level, plus a legend', () => {
    const levels: HeatLevel[] = [0, 1, 2, 3, 4, 0, 0, 3];
    const fixture = TestBed.createComponent(Heatmap);
    fixture.componentRef.setInput('levels', levels);
    fixture.componentRef.setInput('label', 'Daily activity');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const grid = el.querySelector('[role="img"]')!;
    const cells = Array.from(grid.querySelectorAll('i'));

    expect(grid.getAttribute('aria-label')).toBe('Daily activity');
    expect(grid.className).toContain('grid-rows-[repeat(7,13px)]');
    expect(cells.length).toBe(8);
    expect(cells[0].className).toContain('bg-soft');
    expect(cells[3].className).toContain('bg-accent');
    expect(cells[4].className).toContain('bg-secondary');

    const legend = el.querySelector('[aria-hidden]')!;
    expect(legend.textContent).toContain('Less');
    expect(legend.textContent).toContain('More');
    expect(legend.querySelectorAll('i').length).toBe(5);
  });
});
