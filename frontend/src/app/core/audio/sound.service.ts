import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { SettingsStore } from '../settings/settings.store';

export type SoundCue = 'press' | 'right' | 'wrong' | 'ticket';

/** A cue as notes: frequency (Hz), start and length (s), all quiet and short. */
interface Note {
  hz: number;
  at: number;
  length: number;
  type?: OscillatorType;
}

const CUES: Record<SoundCue, Note[]> = {
  press: [{ hz: 660, at: 0, length: 0.05, type: 'triangle' }],
  // A rising major third: "ding-ding".
  right: [
    { hz: 784, at: 0, length: 0.09 },
    { hz: 988, at: 0.08, length: 0.14 },
  ],
  // A low, short falling step.
  wrong: [
    { hz: 330, at: 0, length: 0.1, type: 'triangle' },
    { hz: 262, at: 0.09, length: 0.16, type: 'triangle' },
  ],
  // A little arpeggio, like a ticket being stamped.
  ticket: [
    { hz: 523, at: 0, length: 0.08 },
    { hz: 659, at: 0.07, length: 0.08 },
    { hz: 784, at: 0.14, length: 0.08 },
    { hz: 1047, at: 0.21, length: 0.22 },
  ],
};

const VOLUME = 0.08;

/**
 * Sound effects, made with Web Audio (no files to download): short tones for a press, a right or
 * wrong answer and a new ticket. Silent when "Sound effects" is off, on the server, and where the
 * browser has no Web Audio. The context starts on first use, which is always after a click.
 */
@Injectable({ providedIn: 'root' })
export class SoundService {
  private readonly settings = inject(SettingsStore);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private context: AudioContext | null = null;

  play(cue: SoundCue): void {
    if (!this.settings.soundEffects()) return;
    const ctx = this.audio();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const start = ctx.currentTime + 0.01;
    for (const note of CUES[cue]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type ?? 'sine';
      osc.frequency.value = note.hz;
      // A quick attack and an exponential fade, so notes don't click.
      gain.gain.setValueAtTime(0.0001, start + note.at);
      gain.gain.exponentialRampToValueAtTime(VOLUME, start + note.at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.at + note.length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + note.at);
      osc.stop(start + note.at + note.length + 0.02);
    }
  }

  private audio(): AudioContext | null {
    if (!this.browser || typeof AudioContext === 'undefined') return null;
    this.context ??= new AudioContext();
    return this.context;
  }
}
