import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Skeleton } from './skeleton';

@Component({
  imports: [Skeleton],
  template: `
    <app-skeleton id="card" class="h-24" />
    <app-skeleton id="hero" shape="hero" class="h-60" />
  `,
})
class Host {}

describe('Skeleton', () => {
  it('pulses, keeps its size classes, and is hidden from screen readers', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('#card');
    const hero: HTMLElement = fixture.nativeElement.querySelector('#hero');

    expect(card.getAttribute('aria-hidden')).toBe('true');
    expect([...card.classList]).toEqual(
      expect.arrayContaining(['h-24', 'animate-pulse', 'rounded-lg']),
    );
    expect([...hero.classList]).toEqual(expect.arrayContaining(['h-60', 'rounded-2xl']));
    expect(hero.classList).not.toContain('rounded-lg');
  });
});
