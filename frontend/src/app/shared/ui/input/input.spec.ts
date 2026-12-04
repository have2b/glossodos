import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TextInput } from './input';

@Component({
  imports: [TextInput],
  template: `<input appInput type="email" [invalid]="invalid()" />`,
})
class Host {
  readonly invalid = signal(false);
}

describe('TextInput', () => {
  it('has a hairline border, then a red one and aria-invalid when invalid', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    expect(el.type).toBe('email');
    expect(el.classList).toContain('border-line');
    expect(el.hasAttribute('aria-invalid')).toBe(false);

    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();

    expect(el.classList).toContain('border-bad');
    expect(el.classList).not.toContain('border-line');
    expect(el.getAttribute('aria-invalid')).toBe('true');
  });
});
