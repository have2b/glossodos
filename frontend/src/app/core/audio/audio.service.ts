import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** BCP 47 voices for the course languages. */
const VOICES: Record<string, string> = { de: 'de-DE', en: 'en-GB', vi: 'vi-VN' };

/** Clips kept loaded: a lesson's worth of words and sentences. */
const CACHE_SIZE = 40;

/**
 * What to say: a recorded clip (`url`, generated with Piper and served from the audio bucket) or,
 * without one, `text` through the browser's speech synthesis. A listening question has only the
 * clip: its sentence is the answer, so the server doesn't send it.
 */
export interface Speech {
  url?: string | null;
  text?: string | null;
  /** The course language, e.g. `de`. */
  language: string;
}

/**
 * Plays word and sentence audio. Clips are kept in a small cache, so playing one again (or one
 * preloaded) starts at once; when a clip fails, the text (if any) is spoken instead. Does nothing
 * on the server.
 */
@Injectable({ providedIn: 'root' })
export class AudioService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly clips = new Map<string, HTMLAudioElement>();
  private playing: HTMLAudioElement | null = null;

  private get synthesis(): boolean {
    return this.browser && typeof speechSynthesis !== 'undefined';
  }

  /** Whether `say` can make a sound for this: any clip, or text where speech synthesis exists. */
  canSay(speech: Omit<Speech, 'language'>): boolean {
    return this.browser && (!!speech.url || (!!speech.text && this.synthesis));
  }

  /** Says it, cutting off whatever was playing. `slow` plays at about three quarters speed. */
  say(speech: Speech, slow = false): void {
    if (!this.browser) return;
    this.stop();
    if (!speech.url) {
      this.synthesize(speech, slow);
      return;
    }
    const clip = this.clip(speech.url);
    clip.playbackRate = slow ? 0.75 : 1;
    clip.currentTime = 0;
    this.playing = clip;
    clip.play().catch(() => {
      // Blocked or failed to load: the text, when there is one, still gets said.
      if (this.playing === clip) this.synthesize(speech, slow);
    });
  }

  /** Starts loading clips that will be needed soon (a lesson's listening questions). */
  preload(urls: readonly (string | null | undefined)[]): void {
    if (!this.browser) return;
    for (const url of urls) if (url) this.clip(url);
  }

  stop(): void {
    this.playing?.pause();
    this.playing = null;
    if (this.synthesis) speechSynthesis.cancel();
  }

  private clip(url: string): HTMLAudioElement {
    let clip = this.clips.get(url);
    if (clip) {
      // Most recently used last, so the oldest goes first.
      this.clips.delete(url);
    } else {
      clip = new Audio(url);
      clip.preload = 'auto';
    }
    this.clips.set(url, clip);
    if (this.clips.size > CACHE_SIZE) {
      const oldest = this.clips.keys().next().value!;
      this.clips.delete(oldest);
    }
    return clip;
  }

  private synthesize({ text, language }: Speech, slow: boolean): void {
    if (!text || !this.synthesis) return;
    const lang = VOICES[language] ?? language;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = slow ? 0.7 : 0.95;
    const voice = speechSynthesis.getVoices().find((v) => v.lang === lang);
    if (voice) utterance.voice = voice;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }
}
