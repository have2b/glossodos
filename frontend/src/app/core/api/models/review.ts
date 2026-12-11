import type { GermanArticle, IsoDate, WordForm } from './common';

/** 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type ReviewRating = 1 | 2 | 3 | 4;

export type CardState = 'new' | 'learning' | 'review' | 'relearning';

/** `GET /api/review/summary`: today's counts across the learner's courses. */
export interface ReviewSummary {
  /** Cards seen before that are due now. */
  dueReview: number;
  /** New cards still allowed today. */
  dueNew: number;
  /** Cards in the review state. */
  learned: number;
  /** Cards that reached the review state in the last 7 days. */
  learnedThisWeek: number;
  estimatedMinutes: number;
  /** When the next card comes back; null while cards are due. */
  nextDueAt: IsoDate | null;
  comingUp: ComingUpWord[];
}

export interface ComingUpWord {
  wordId: string;
  article?: GermanArticle | null;
  word: string;
  translation: string | null;
  dueAt: IsoDate;
}

/** One card from `GET /api/review/queue`, word content in the UI language. */
export interface ReviewCard {
  id: string;
  courseId: string;
  wordId: string;
  /** Zone of the line that introduces the word. */
  zone: number;
  partOfSpeech: 'noun' | 'verb' | 'other';
  article?: GermanArticle | null;
  word: string;
  ipa: string | null;
  translation: string | null;
  example: string | null;
  exampleTranslation: string | null;
  forms: WordForm[];
  audioUrl: string | null;
  state: CardState;
  /** When the card comes back for each rating, in seconds. */
  intervals: Record<ReviewRating, number>;
}

/** `POST /api/review/cards/{id}/review`. */
export interface ReviewedCard {
  id: string;
  state: CardState;
  due: IsoDate;
  scheduledDays: number;
}

/** `POST /api/review/cards`. */
export interface AddedCard {
  id: string;
  wordId: string;
  /** False when the word was already in the deck. */
  created: boolean;
}
