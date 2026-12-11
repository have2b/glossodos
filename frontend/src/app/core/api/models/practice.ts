/** What a question asks for. `choice` translates, `gap` fills a blank, `listen` picks the meaning. */
export type QuestionKind = 'choice' | 'gap' | 'article' | 'build' | 'listen' | 'speak';

export type Skill = 'reading' | 'writing' | 'listening' | 'speaking';

/** A practice question as the server sends it: without the answer. */
export interface Question {
  /** Position in the session, from 0. */
  n: number;
  exerciseId: string;
  kind: QuestionKind;
  skill: Skill;
  /** What to do, already in the UI language ("How do you say "thank you"?"). */
  instruction: string;
  /**
   * The sentence (`___` marks the gap). A `listen` question comes without it: its clip is played
   * and the answer result brings the transcript.
   */
  text: string | null;
  hint: string | null;
  /** The choices, or for `build` the word bank. */
  options: string[];
  /** `listen` only: the generated clip of the sentence (its name doesn't give the sentence away). */
  audioUrl?: string | null;
}

/** The station a session is at. `name` is in the target language ("Am Bahnhof"). */
export interface PracticeStation {
  id: string;
  courseId: string;
  zoneId: string;
  number: number;
  name: string;
  /** XP for finishing (lessons) or passing (exams). */
  xp: number;
  /** Share of correct answers an exam needs; null for lessons. */
  passMark: number | null;
}

/** `POST /api/practice/sessions` and `GET /api/practice/sessions/{id}`. */
export interface PracticeSession {
  id: string;
  /** A placement test asks a few questions per zone; its station is a stand-in with no name. */
  kind: 'lesson' | 'exam' | 'placement';
  status: 'active' | 'finished' | 'abandoned';
  station: PracticeStation;
  questions: Question[];
  /** Results of the questions answered or skipped so far, in order. */
  answered: AnswerResult[];
  /** The next question to answer (`questions.length` when all are answered). */
  position: number;
  /** Running XP: 4 per correct answer. */
  xp: number;
  startedAt: string;
  result: SessionResult | null;
}

/** Index of the chosen option, or the word-bank indexes in the order placed. */
/** A choice, a built sentence (word-bank indexes in order), or what the speech recognizer heard. */
export type Answer = { choice: number } | { tokens: number[] } | { transcript: string };

/** `POST …/items/{n}/answer` and `…/skip`. */
export interface AnswerResult {
  correct: boolean;
  skipped: boolean;
  correctAnswer: string;
  note: string | null;
  /** `listen` only: the sentence that was spoken. */
  transcript?: string | null;
}

/** `POST /api/practice/sessions/{id}/finish`. */
export interface SessionResult {
  correct: number;
  total: number;
  /** XP earned: the station's for a lesson; an exam's only when passed. */
  xp: number;
  durationSec: number;
  /** Exams only. */
  passed: boolean | null;
  /** The next stop; null after a failed exam or at the end of the line. After a placement test, where the learner now starts. */
  nextStation: { id: string; name: string } | null;
  /** Placement tests only. */
  placement?: Placement | null;
}

/** What a placement test decided: the learner starts at the first station of `startZoneNumber`. */
export interface Placement {
  startZoneId: string;
  /** 1 for the line's first zone. */
  startZoneNumber: number;
  zonesPassed: number;
  zoneScores: Record<string, number>;
}

/** Running XP per correct answer, as the server counts it. */
export const XP_PER_CORRECT = 4;
