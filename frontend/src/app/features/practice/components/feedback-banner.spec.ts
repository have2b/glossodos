import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AnswerResult } from '../../../core/api/models';
import { FeedbackBanner } from './feedback-banner';

@Component({
  imports: [FeedbackBanner],
  template: `<app-feedback-banner [result]="result()" [lang]="lang()" />`,
})
class Host {
  readonly result = signal<AnswerResult>({
    correct: true,
    skipped: false,
    correctAnswer: 'das',
    note: 'das Gleis, die Gleise',
  });
  readonly lang = signal('de');
}

describe('FeedbackBanner', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('praises in the language being learned, with the note', () => {
    const { el } = render();

    expect(el.querySelector('b [lang="de"]')?.textContent).toBe('Richtig!');
    expect(el.textContent).toContain('das Gleis, die Gleise');
    expect(el.textContent).not.toContain('Answer:');
    expect(el.querySelector('app-feedback-banner')?.className).toContain('bg-good-soft');
  });

  it('praises an English course in English', () => {
    const { fixture, host, el } = render();
    host.lang.set('en');
    fixture.detectChanges();

    expect(el.querySelector('b')?.textContent?.trim()).toBe('Correct!');
  });

  it('gives the right answer when wrong or skipped', () => {
    const { fixture, host, el } = render();
    host.result.update((r) => ({ ...r, correct: false }));
    fixture.detectChanges();
    expect(el.querySelector('b')?.textContent?.trim()).toBe('Not quite.');
    expect(el.querySelector('strong[lang="de"]')?.textContent).toBe('das');
    expect(el.querySelector('app-feedback-banner')?.className).toContain('bg-bad-soft');

    host.result.update((r) => ({ ...r, skipped: true }));
    fixture.detectChanges();
    expect(el.querySelector('b')?.textContent?.trim()).toBe('Skipped.');
  });
});
