import type { CourseRef, GermanArticle, IsoDate, WordForm, WordRef } from './common';

/** 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type ReviewRating = 1 | 2 | 3 | 4;

/** `GET /api/review/summary` (phase 4). */
export interface ReviewSummary {
  course: CourseRef;
  dueReview: number;
  dueNew: number;
  learned: number;
  estimatedMinutes: number;
  nextDueAt: IsoDate | null;
  comingUp: (WordRef & { translation: string })[];
}

/** One card from `GET /api/review/queue` (phase 4). */
export interface ReviewCard {
  id: string;
  zone: number;
  partOfSpeech: 'noun' | 'verb' | 'other';
  article?: GermanArticle;
  word: string;
  ipa: string;
  translation: string;
  example: string;
  exampleTranslation: string;
  forms: WordForm[];
  /** When the card comes back for each rating, in seconds. */
  intervals: Record<ReviewRating, number>;
}
