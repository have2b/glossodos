import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IconButton } from './icon-button';

@Component({
  imports: [IconButton],
  template: `
    <button appIconButton type="button" aria-label="Close">x</button>
    <button appIconButton tone="rail" type="button" aria-label="Back">x</button>
  `,
})
class Host {}

describe('IconButton', () => {
  it('is a square 32px button with its aria-label', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const [surface, rail] = fixture.nativeElement.querySelectorAll('button') as HTMLButtonElement[];

    expect(surface.getAttribute('aria-label')).toBe('Close');
    expect(surface.classList).toContain('size-8');
    expect(surface.classList).toContain('rounded-md');
    expect(surface.classList).toContain('bg-card');
    expect(rail.getAttribute('aria-label')).toBe('Back');
    expect(rail.classList).toContain('hover:bg-rail-hover');
  });
});
