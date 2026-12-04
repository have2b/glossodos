import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { QuizHeader } from './quiz-header';

@Component({
  imports: [QuizHeader],
  template: `<app-quiz-header
    [total]="5"
    [index]="index()"
    [done]="done()"
    [xp]="xp()"
    station="Am Bahnhof"
    (close)="closed = true"
  />`,
})
class Host {
  readonly index = signal(2);
  readonly done = signal(false);
  readonly xp = signal(8);
  closed = false;
}

describe('QuizHeader', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('draws a stop per question plus the station, at the open question', () => {
    const { el } = render();
    const track = el.querySelector('app-transit-track')!;

    expect(track.getAttribute('aria-label')).toBe('Question 3 of 5');
    const stops = [...track.querySelectorAll('li')].map((li) => li.textContent?.trim());
    expect(stops).toEqual(['1', '2', '3', '4', '5', 'Am Bahnhof']);
    expect(track.querySelector('[aria-current="step"]')?.textContent?.trim()).toBe('3');
  });

  it('shows the XP so far, then the XP earned', () => {
    const { fixture, host, el } = render();
    expect(el.textContent).toContain('8 XP');

    host.done.set(true);
    host.xp.set(20);
    fixture.detectChanges();
    expect(el.textContent).toContain('+20 XP');
    expect(el.querySelector('[aria-current="step"]')?.textContent?.trim()).toBe('Am Bahnhof');
  });

  it('emits close', () => {
    const { host, el } = render();
    (el.querySelector('[aria-label="Close"]') as HTMLButtonElement).click();
    expect(host.closed).toBe(true);
  });
});
