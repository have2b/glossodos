import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Mascot, MascotPose } from './mascot';

@Component({
  imports: [Mascot],
  template: `<app-mascot [pose]="pose()" [size]="80" [alt]="alt()" pop />`,
})
class Host {
  readonly pose = signal<MascotPose>('sleeping');
  readonly alt = signal('');
}

describe('Mascot', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, img: fixture.nativeElement.querySelector('img') as HTMLImageElement };
  }

  it('shows the pose and keeps the art in proportion', () => {
    const { img } = render();

    expect(img.getAttribute('src')).toBe('mascot/sleeping.svg');
    expect(img.width).toBe(80);
    expect(img.height).toBe(82);
    expect(img.classList).toContain('animate-comic-in');
  });

  it('is hidden from screen readers unless it has alt text', () => {
    const { fixture, img } = render();
    expect(img.getAttribute('aria-hidden')).toBe('true');

    fixture.componentInstance.alt.set('Pip is asleep');
    fixture.detectChanges();

    expect(img.getAttribute('aria-hidden')).toBeNull();
    expect(img.alt).toBe('Pip is asleep');
  });
});
