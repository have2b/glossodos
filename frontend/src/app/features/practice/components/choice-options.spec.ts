import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AnswerResult } from '../../../core/api/models';
import { ChoiceOptions } from './choice-options';

@Component({
  imports: [ChoiceOptions],
  template: `<app-choice-options
    [options]="options()"
    [selection]="selection()"
    [result]="result()"
    lang="de"
    (pick)="picked = $event"
  />`,
})
class Host {
  readonly options = signal(['der', 'die', 'das']);
  readonly selection = signal<number | null>(null);
  readonly result = signal<AnswerResult | null>(null);
  picked: number | null = null;
}

describe('ChoiceOptions', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = () => [...el.querySelectorAll('button')];
    return { fixture, host: fixture.componentInstance, el, buttons };
  }

  it('numbers the options and emits the one picked', () => {
    const { host, buttons } = render();

    expect(buttons().map((b) => b.querySelector('kbd')?.textContent)).toEqual(['1', '2', '3']);
    expect(buttons()[0].querySelector('[lang="de"]')?.textContent).toBe('der');
    buttons()[1].click();
    expect(host.picked).toBe(1);
  });

  it('puts three options (articles) in one row and four in two columns', () => {
    const { fixture, host, el } = render();
    const group = el.querySelector('app-choice-options')!;
    expect(group.className).toContain('sm:grid-cols-3');

    host.options.set(['a', 'b', 'c', 'd']);
    fixture.detectChanges();
    expect(group.className).toContain('sm:grid-cols-2');
  });

  it('marks the right option and a wrong pick once graded, and locks', () => {
    const { fixture, host, buttons } = render();
    host.selection.set(0);
    host.result.set({ correct: false, skipped: false, correctAnswer: 'das', note: null });
    fixture.detectChanges();

    expect(buttons()[0].className).toContain('bg-bad-soft');
    expect(buttons()[0].className).toContain('animate-shake');
    expect(buttons()[2].className).toContain('bg-good-soft');
    expect(buttons()[2].className).not.toContain('animate-pop');
    expect(buttons().every((b) => b.disabled)).toBe(true);
  });

  it('pops a right pick', () => {
    const { fixture, host, buttons } = render();
    host.selection.set(2);
    host.result.set({ correct: true, skipped: false, correctAnswer: 'das', note: null });
    fixture.detectChanges();

    expect(buttons()[2].className).toContain('animate-pop');
  });
});
