/** BCP 47 tags the recognizer listens for, per course language. */
const LOCALES: Record<string, string> = { de: 'de-DE', en: 'en-US' };

/** The part of the Web Speech API's `SpeechRecognition` the app uses. */
export interface Recognizer {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

type RecognizerClass = new () => Recognizer;

/** The browser's recognizer (Chrome, Edge and Safari still prefix it), or null without one. */
export function recognizerClass(): RecognizerClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognizerClass;
    webkitSpeechRecognition?: RecognizerClass;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Whether speaking drills can be asked here (the server leaves them out otherwise). */
export function canRecognizeSpeech(): boolean {
  return recognizerClass() !== null;
}

/** A recognizer for one sentence in `language` (`de`, `en`), with interim results; null without one. */
export function recognizer(language: string): Recognizer | null {
  const Class = recognizerClass();
  if (!Class) return null;
  const r = new Class();
  r.lang = LOCALES[language] ?? language;
  r.interimResults = true;
  r.maxAlternatives = 1;
  r.continuous = false;
  return r;
}
