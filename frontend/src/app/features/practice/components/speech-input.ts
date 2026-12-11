import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { LucideMic, LucideRotateCcw } from '@lucide/angular';
import type { AnswerResult } from '../../../core/api/models';
import { recognizer, type Recognizer } from '../../../core/speech/speech-recognition';

type MicState = 'idle' | 'listening' | 'heard' | 'blocked' | 'missed';

/**
 * A speaking drill's answer: tap the mic, say the sentence, and what the browser's recognizer heard
 * becomes the answer (the server grades it). While listening, the words appear as they're
 * recognized. A blocked microphone or silence says what to do; Skip is always there.
 */
@Component({
  selector: 'app-speech-input',
  imports: [LucideMic, LucideRotateCcw],
  host: { class: 'flex flex-col items-center gap-3 py-2' },
  template: `
    <button
      type="button"
      class="relative grid size-18 cursor-pointer place-items-center rounded-full border border-line bg-card text-accent-ink shadow-card transition hover:bg-soft disabled:cursor-default disabled:opacity-60 motion-reduce:transition-none"
      [class.bg-accent]="state() === 'listening'"
      [class.text-on-accent]="state() === 'listening'"
      [disabled]="disabled() || !!result()"
      [attr.aria-pressed]="state() === 'listening'"
      [attr.aria-label]="state() === 'listening' ? stopLabel : startLabel"
      (click)="toggle()"
    >
      @if (state() === 'listening') {
        <span
          class="absolute inset-0 animate-ping rounded-full bg-accent opacity-30 motion-reduce:hidden"
          aria-hidden="true"
        ></span>
      }
      <svg lucideMic [size]="28" aria-hidden="true"></svg>
    </button>

    <div class="min-h-12 text-center" aria-live="polite">
      @switch (state()) {
        @case ('idle') {
          <p class="text-sm text-muted" i18n="@@practice.speak.tap">
            Tap the microphone and say the sentence.
          </p>
        }
        @case ('listening') {
          <p class="text-sm text-muted" i18n="@@practice.speak.listening">Listening…</p>
          <p class="text-lg font-medium" [attr.lang]="lang()">{{ interim() }}</p>
        }
        @case ('heard') {
          <p class="label" i18n="@@practice.speak.heard">You said</p>
          <p class="text-lg font-medium" [attr.lang]="lang()">“{{ transcript() }}”</p>
        }
        @case ('blocked') {
          <p class="text-sm text-bad" role="alert" i18n="@@practice.speak.blocked">
            The microphone is blocked. Allow it for this site, or skip this one.
          </p>
        }
        @case ('missed') {
          <p class="text-sm text-warn-ink" i18n="@@practice.speak.missed">
            Didn't catch that. Try again.
          </p>
        }
      }
    </div>

    @if (state() === 'heard' && !result()) {
      <button
        type="button"
        class="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        [disabled]="disabled()"
        (click)="toggle()"
      >
        <svg lucideRotateCcw [size]="14" aria-hidden="true"></svg>
        <ng-container i18n="@@practice.speak.again">Say it again</ng-container>
      </button>
    }
  `,
})
export class SpeechInput {
  /** The course language, e.g. `de`. */
  readonly lang = input.required<string>();
  /** What was heard so far (the store's answer). */
  readonly transcript = input<string | null>(null);
  readonly result = input<AnswerResult | null>(null);
  readonly disabled = input(false);
  readonly heard = output<string>();

  protected readonly listening = signal(false);
  protected readonly problem = signal<'blocked' | 'missed' | null>(null);
  protected readonly interim = signal('');
  protected readonly state = computed<MicState>(() => {
    if (this.listening()) return 'listening';
    if (this.transcript()) return 'heard';
    return this.problem() ?? 'idle';
  });

  protected readonly startLabel = $localize`:@@practice.speak.start:Start speaking`;
  protected readonly stopLabel = $localize`:@@practice.speak.stop:Stop listening`;

  private active: Recognizer | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.active?.abort());
  }

  protected toggle(): void {
    if (this.active) {
      this.active.stop();
      return;
    }
    const r = recognizer(this.lang());
    if (!r) {
      this.problem.set('blocked');
      return;
    }
    let final = '';
    r.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0]?.transcript ?? '';
        if (event.results[i].isFinal) final += text;
        else interim += text;
      }
      this.interim.set((final + interim).trim());
    };
    r.onerror = (event) => {
      this.problem.set(
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? 'blocked'
          : 'missed',
      );
    };
    r.onend = () => {
      this.active = null;
      this.listening.set(false);
      const said = (final || this.interim()).trim();
      this.interim.set('');
      if (said) {
        this.problem.set(null);
        this.heard.emit(said);
      } else if (!this.problem()) {
        this.problem.set('missed');
      }
    };
    this.problem.set(null);
    this.interim.set('');
    this.active = r;
    this.listening.set(true);
    try {
      r.start();
    } catch {
      this.active = null;
      this.listening.set(false);
      this.problem.set('missed');
    }
  }
}
