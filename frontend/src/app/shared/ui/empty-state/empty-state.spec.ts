import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmptyState } from './empty-state';

@Component({
  imports: [EmptyState],
  template: `
    <app-empty-state id="with" heading="No lines yet" pose="conductor">
      Pick a line to start.
      <button empty-action type="button">Start a new line</button>
    </app-empty-state>
    <app-empty-state id="without" heading="No tickets yet">Finish a line.</app-empty-state>
  `,
})
class Host {}

describe('EmptyState', () => {
  let el: HTMLElement;

  beforeEach(() => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('shows the heading, the explanation, Bao and the action', () => {
    const state = el.querySelector('#with')!;

    expect(state.querySelector('h2')?.textContent).toBe('No lines yet');
    expect(state.querySelector('p')?.textContent?.trim()).toBe('Pick a line to start.');
    expect(state.querySelector('app-mascot')).not.toBeNull();
    expect(state.querySelector('button')?.textContent).toBe('Start a new line');
  });

  it('collapses the action row when there is no action', () => {
    expect(el.querySelector('#without button')).toBeNull();
  });
});
