import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Card } from './card';

@Component({
  imports: [Card],
  template: `
    <app-card id="plain">Body</app-card>
    <app-card id="headed" heading="Your lines">
      <a card-action href="/lines">All lines</a>
      Body
    </app-card>
    <app-card id="flush" flush>Body</app-card>
  `,
})
class Host {}

describe('Card', () => {
  let el: HTMLElement;

  beforeEach(() => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('has no header without a heading', () => {
    const card = el.querySelector('#plain')!;

    expect(card.querySelector('h2')).toBeNull();
    expect(card.textContent?.trim()).toBe('Body');
    expect(card.classList).toContain('p-4.5');
  });

  it('puts the heading and the action in the header row', () => {
    const header = el.querySelector('#headed h2')!.parentElement!;

    expect(header.querySelector('h2')?.textContent).toBe('Your lines');
    expect(header.querySelector('a[card-action]')?.textContent).toBe('All lines');
  });

  it('drops the padding when flush', () => {
    const card = el.querySelector('#flush')!;

    expect(card.classList).not.toContain('p-4.5');
    expect(card.classList).toContain('overflow-hidden');
    expect(card.classList).toContain('border-line');
  });
});
