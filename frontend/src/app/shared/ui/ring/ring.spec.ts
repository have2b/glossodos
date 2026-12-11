import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Ring } from './ring';

@Component({
  imports: [Ring],
  template: `
    <app-ring [value]="30" [max]="50" tone="progress" label="30 of 50 XP"
      >30<small>/ 50 XP</small></app-ring
    >
    <app-ring [value]="0" label="Nothing yet">0</app-ring>
  `,
})
class Host {}

describe('Ring', () => {
  const C = 2 * Math.PI * 15.5;

  it('draws the filled part and shows the projected content', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const [ring, empty] = fixture.nativeElement.querySelectorAll('app-ring') as HTMLElement[];
    const arc = ring.querySelectorAll('circle')[1];

    expect(ring.getAttribute('role')).toBe('img');
    expect(ring.getAttribute('aria-label')).toBe('30 of 50 XP');
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(C * 0.4);
    expect(ring.textContent).toContain('/ 50 XP');
    // A zero-length round-capped stroke would still draw a dot.
    expect(empty.querySelectorAll('circle')[1].getAttribute('visibility')).toBe('hidden');
  });

  it('fills XP rings in the progress color and others in the accent', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const [xp, other] = fixture.nativeElement.querySelectorAll('app-ring') as HTMLElement[];

    expect(xp.querySelectorAll('circle')[1].classList).toContain('stroke-progress');
    expect(other.querySelectorAll('circle')[1].classList).toContain('stroke-accent');
    expect(xp.querySelectorAll('circle')[1].classList).toContain('transition-[stroke-dashoffset]');
  });
});
