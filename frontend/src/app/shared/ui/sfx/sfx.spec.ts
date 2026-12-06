import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Sfx } from './sfx';
import { SpeechBubble } from '../speech-bubble/speech-bubble';

@Component({
  imports: [Sfx, SpeechBubble],
  template: `
    <app-sfx tone="good" [tilt]="6">DING!</app-sfx>
    <app-speech-bubble tone="bad" tail="bottom" [live]="true">Fast!</app-speech-bubble>
  `,
})
class Host {}

describe('Sfx and SpeechBubble', () => {
  it('stamps a decorative sound word at the given angle', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const sfx = fixture.nativeElement.querySelector('app-sfx') as HTMLElement;

    expect(sfx.getAttribute('aria-hidden')).toBe('true');
    expect(sfx.classList).toContain('text-good');
    expect(sfx.style.getPropertyValue('--sfx-tilt')).toBe('6deg');
  });

  it('announces a live speech bubble in its tone', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const bubble = fixture.nativeElement.querySelector('app-speech-bubble') as HTMLElement;

    expect(bubble.getAttribute('aria-live')).toBe('polite');
    expect(bubble.classList).toContain('text-bad');
    expect(bubble.textContent).toContain('Fast!');
  });
});
