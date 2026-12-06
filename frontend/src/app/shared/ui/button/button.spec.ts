import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Button, ButtonVariant } from './button';

@Component({
  imports: [Button],
  template: `<button appButton [variant]="variant()" type="button">Go</button>`,
})
class Host {
  readonly variant = signal<ButtonVariant>('secondary');
}

describe('Button', () => {
  function render(variant: ButtonVariant) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.variant.set(variant);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  }

  it.each<[ButtonVariant, string]>([
    ['secondary', 'shadow-card'],
    ['primary', 'bg-accent'],
    ['soft', 'bg-accent-soft'],
    ['ghost', 'text-muted'],
    ['danger', 'bg-bad'],
    ['danger-soft', 'text-bad'],
    ['press', 'shadow-press'],
    ['press-outline', 'shadow-press-ink'],
  ])('%s variant uses %s', (variant, cls) => {
    const button = render(variant);

    expect(button.classList).toContain(cls);
    expect(button.textContent).toBe('Go');
  });

  it('keeps the native button type', () => {
    expect(render('secondary').type).toBe('button');
  });
});
