import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** BCP 47 voices for the course languages. */
const VOICES: Record<string, string> = { de: 'de-DE', en: 'en-GB', vi: 'vi-VN' };

/**
 * Speaks lesson sentences. For now the browser's speech synthesis stands in for recorded audio
 * (phase 7); swapping the source changes only this service. Does nothing on the server or where
 * the browser has no speech synthesis.
 */
@Injectable({ providedIn: 'root' })
export class AudioService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Whether `speak` can make a sound here. */
  get supported(): boolean {
    return this.browser && typeof speechSynthesis !== 'undefined';
  }

  /** Says `text` in `language` (`de`, `en`…), cutting off whatever was being said. */
  speak(text: string, language: string, slow = false): void {
    if (!this.supported) return;
    const lang = VOICES[language] ?? language;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = slow ? 0.7 : 0.95;
    const voice = speechSynthesis.getVoices().find((v) => v.lang === lang);
    if (voice) utterance.voice = voice;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }

  stop(): void {
    if (this.supported) speechSynthesis.cancel();
  }
}
