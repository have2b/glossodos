/** Hand-written until phase 1 generates the API types from the gateway's OpenAPI document. */

/** Date in ISO 8601 (`2026-12-01`) or date-time (`2026-12-01T07:30:00Z`) form. */
export type IsoDate = string;

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type GermanArticle = 'der' | 'die' | 'das';

/** A course's line color, matching the progress-bar colors. */
export type LineColor = 'orange' | 'blue';

/** A course the learner follows, as shown on tabs, tags and pills. */
export interface CourseRef {
  id: string;
  /** Course language, in that language: "Deutsch", "English". */
  name: string;
  level: CefrLevel;
  color: LineColor;
}

/** A word as lesson content. `article` only for German nouns. */
export interface WordRef {
  article?: GermanArticle;
  word: string;
}

/** One station on a line, as drawn on a transit track. */
export interface TrackStop {
  id: string;
  name: string;
  exam?: boolean;
}

export type SkillKind = 'listening' | 'reading' | 'speaking' | 'writing';

/** Grammatical forms shown under a word; the label is UI text, so it comes as a code. */
export interface WordForm {
  kind: 'plural' | 'past' | 'builtFrom';
  value: string;
}
