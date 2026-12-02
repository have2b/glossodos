import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Switch } from './switch';

@Component({
  imports: [Switch],
  template: `<app-switch label="Sound effects" [(checked)]="on" />`,
})
class Host {
  readonly on = signal(true);
}

describe('Switch', () => {
  it('is a labelled checkbox switch bound both ways', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    expect(input.type).toBe('checkbox');
    expect(input.getAttribute('role')).toBe('switch');
    expect(input.getAttribute('aria-label')).toBe('Sound effects');
    expect(input.checked).toBe(true);

    input.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.on()).toBe(false);

    fixture.componentInstance.on.set(true);
    fixture.detectChanges();
    expect(input.checked).toBe(true);
  });
});
