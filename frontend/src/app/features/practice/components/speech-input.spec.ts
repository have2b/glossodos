import { TestBed } from '@angular/core/testing';
import type { RecognitionEvent } from '../../../core/speech/speech-recognition';
import { SpeechInput } from './speech-input';

/** The last recognizer the component made, driven by the test. */
let last: FakeRecognizer;

class FakeRecognizer {
  lang = '';
  interimResults = false;
  maxAlternatives = 1;
  continuous = false;
  onresult: ((event: RecognitionEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => this.onend?.());
  abort = vi.fn();
  constructor() {
    last = this;
  }
  hear(text: string, isFinal: boolean) {
    const result = Object.assign([{ transcript: text }], { isFinal });
    this.onresult?.({ resultIndex: 0, results: [result] });
  }
}

describe('SpeechInput', () => {
  beforeEach(() => vi.stubGlobal('webkitSpeechRecognition', FakeRecognizer));
  afterEach(() => vi.unstubAllGlobals());

  function create() {
    const fixture = TestBed.createComponent(SpeechInput);
    fixture.componentRef.setInput('lang', 'de');
    const heard: string[] = [];
    fixture.componentInstance.heard.subscribe((t) => heard.push(t));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const mic = () => el.querySelector('button[aria-pressed]') as HTMLButtonElement;
    return { fixture, el, mic, heard };
  }

  it('listens in the course language, shows words as they come, and hands over the sentence', () => {
    const { fixture, el, mic, heard } = create();

    mic().click();
    fixture.detectChanges();
    expect(last.lang).toBe('de-DE');
    expect(last.start).toHaveBeenCalled();
    expect(mic().getAttribute('aria-pressed')).toBe('true');

    last.hear('Der Zug', false);
    fixture.detectChanges();
    expect(el.textContent).toContain('Der Zug');

    last.hear('Der Zug ist pünktlich', true);
    last.onend!();
    fixture.componentRef.setInput('transcript', heard[0]);
    fixture.detectChanges();
    expect(heard).toEqual(['Der Zug ist pünktlich']);
    expect(el.textContent).toContain('You said');
    expect(el.textContent).toContain('Say it again');
  });

  it('says when the microphone is blocked or nothing was heard', () => {
    const { fixture, el, mic, heard } = create();

    mic().click();
    last.onerror!({ error: 'not-allowed' });
    last.onend!();
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('microphone is blocked');

    mic().click();
    last.onend!();
    fixture.detectChanges();
    expect(el.textContent).toContain("Didn't catch that");
    expect(heard).toEqual([]);
  });
});
