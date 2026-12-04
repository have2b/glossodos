import { TestBed } from '@angular/core/testing';
import { ProgressBar } from './progress-bar';

describe('ProgressBar', () => {
  function render(value: number, color?: 'ink' | 'orange' | 'blue') {
    const fixture = TestBed.createComponent(ProgressBar);
    fixture.componentRef.setInput('value', value);
    if (color) fixture.componentRef.setInput('color', color);
    fixture.componentRef.setInput('label', 'Deutsch A1');
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { host, fill: host.querySelector('span')! };
  }

  it('fills to the value and exposes it as a progressbar', () => {
    const { host, fill } = render(60, 'orange');

    expect(host.getAttribute('role')).toBe('progressbar');
    expect(host.getAttribute('aria-valuenow')).toBe('60');
    expect(host.getAttribute('aria-label')).toBe('Deutsch A1');
    expect(fill.style.width).toBe('60%');
    expect(fill.classList).toContain('bg-orange-line');
  });

  it.each([
    [-5, '0'],
    [140, '100'],
    [33.4, '33'],
  ])('clamps and rounds %d to %s', (value, expected) => {
    expect(render(value).host.getAttribute('aria-valuenow')).toBe(expected);
  });
});
