import { TestBed } from '@angular/core/testing';
import { TransitStop, TransitTrack } from './transit-track';

describe('TransitTrack', () => {
  const stops: TransitStop[] = [
    { name: 'Zahlen' },
    { name: 'Im Café', label: 'wide' },
    { name: 'Am Bahnhof' },
    { name: 'Einkaufen', label: 'hidden' },
    { name: 'Prüfung 2', exam: true },
  ];

  function render(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(TransitTrack);
    fixture.componentRef.setInput('stops', stops);
    fixture.componentRef.setInput('current', 2);
    fixture.componentRef.setInput('label', 'Course progress');
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      el,
      dots: Array.from(el.querySelectorAll<HTMLElement>('[aria-hidden] > span')).slice(2),
      fill: el.querySelectorAll<HTMLElement>('[aria-hidden] > span')[1],
      labels: Array.from(el.querySelectorAll('li')),
    };
  }

  it('lists every stop for screen readers and marks the current one', () => {
    const { el, labels } = render();

    expect(el.getAttribute('role')).toBe('group');
    expect(el.getAttribute('aria-label')).toBe('Course progress');
    expect(labels.map((l) => l.textContent?.trim())).toEqual(stops.map((s) => s.name));
    expect(labels.map((l) => l.getAttribute('aria-current'))).toEqual([
      null,
      null,
      'step',
      null,
      null,
    ]);
  });

  it('spreads stops evenly and fills the line up to the current stop', () => {
    const { dots, fill } = render();

    expect(dots[0].style.left).toBe('calc((100% - 1rem) * 0)');
    expect(dots[1].style.left).toBe('calc((100% - 1rem) * 0.25)');
    // The exam stop is 4px larger, so it moves 2px left to stay centered.
    expect(dots[4].style.left).toBe('calc((100% - 1rem) * 1 - 0.125rem)');
    expect(fill.style.width).toBe('calc((100% - 1rem) * 0.5)');
  });

  it('styles stops by state and tone', () => {
    const rail = render().dots;
    expect(rail[0].className).toContain('bg-rail-ink');
    expect(rail[2].className).toContain('bg-accent');
    expect(rail[3].className).toContain('border-rail-muted');
    expect(rail[4].className).toContain('border-double');

    const surface = render({ tone: 'surface' }).dots;
    expect(surface[0].className).toContain('bg-ink');
    expect(surface[3].className).toContain('border-line');
    expect(surface[4].className).toContain('rounded-md');
  });

  it('hides labels per stop or entirely', () => {
    const { labels } = render();
    expect(labels[1].className).toContain('max-sm:sr-only');
    expect(labels[3].className).toContain('sr-only');

    const { el } = render({ labels: false });
    expect(el.querySelector('ol')?.classList).toContain('sr-only');
  });
});
