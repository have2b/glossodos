import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Segmented, SegmentedOption } from './segmented';

@Component({
  imports: [Segmented],
  template: `<app-segmented label="Daily goal" [options]="options" [(value)]="goal" />`,
})
class Host {
  readonly options: SegmentedOption<number>[] = [
    { value: 10, label: 'Casual', sub: '10 XP' },
    { value: 30, label: 'Regular', sub: '30 XP' },
    { value: 50, label: 'Serious' },
  ];
  readonly goal = signal(30);
}

describe('Segmented', () => {
  it('marks the chosen option and updates the bound value on click', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const group = el.querySelector('app-segmented')!;
    const buttons = Array.from(el.querySelectorAll('button'));
    const pressed = () => buttons.map((b) => b.getAttribute('aria-pressed'));

    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Daily goal');
    expect(buttons[0].textContent).toContain('10 XP');
    expect(buttons[2].querySelector('small')).toBeNull();
    expect(pressed()).toEqual(['false', 'true', 'false']);

    buttons[2].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.goal()).toBe(50);
    expect(pressed()).toEqual(['false', 'false', 'true']);
  });
});
