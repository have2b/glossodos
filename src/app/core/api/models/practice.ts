/** A practice question as the server sends it: without the answer (phase 3). */
export type Question = ChoiceQuestion | BuildQuestion;

/** What the question asks; the page shows the localized instruction for it. */
export type QuestionKind = 'translate' | 'gap' | 'article' | 'listen';

export interface ChoiceQuestion {
  type: 'choice';
  kind: QuestionKind;
  /** `___` marks the gap. */
  prompt: string;
  hint?: string;
  /** Prompt is spoken and hidden until answered. */
  audio?: boolean;
  options: string[];
}

export interface BuildQuestion {
  type: 'build';
  kind: 'build';
  prompt: string;
  hint?: string;
  /** Shuffled words to put in order. */
  tokens: string[];
}

/** `POST /api/practice/sessions` (phase 3). */
export interface PracticeSession {
  id: string;
  station: { id: string; name: string };
  questions: Question[];
}

/** Index of the chosen option, or the token indexes in the order picked. */
export type Answer = { choice: number } | { tokens: number[] };

/** `POST /api/practice/sessions/{id}/items/{n}/answer`. */
export interface AnswerResult {
  correct: boolean;
  correctAnswer: string;
  note: string;
}

/** `POST /api/practice/sessions/{id}/finish`. */
export interface SessionResult {
  correct: number;
  total: number;
  xp: number;
  durationSec: number;
  nextStationId: string | null;
}
