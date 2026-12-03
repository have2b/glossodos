import type { CefrLevel, CourseRef, GermanArticle, IsoDate } from './common';

export type StationState = 'done' | 'now' | 'locked';

/** A course as the catalog describes it: its line badge plus the next CEFR level. */
export interface LineCourse extends CourseRef {
  /** The level after this course, the target of "stops to …"; null for C2. */
  nextLevel: CefrLevel | null;
  /** Short badge text ("A1"). */
  tag: string;
  /** The language being learned (`de`, `en`). */
  targetLanguage: string;
}

/** `GET /api/catalog/courses`: every course, for "New line". */
export interface CatalogCourse extends LineCourse {
  zones: number;
  stations: number;
}

/** `GET /api/learner/me/enrollments`: a line the learner follows. */
export interface Enrollment {
  courseId: string;
  currentStationId: string;
  status: 'active' | 'completed';
  enrolledAt: IsoDate;
  lastActiveAt: IsoDate;
}

export interface LineSummary {
  stationsDone: number;
  stations: number;
  interchangesPassed: number;
  interchanges: number;
  stopsToNextLevel: number;
  nextLevel: CefrLevel | null;
  /** Time spent on this line (from phase 5), null until known. */
  seconds: number | null;
}

/** A part of the line the gateway couldn't load; the page says so instead of failing. */
export type LineSource = 'catalog' | 'learner';

/** `GET /api/lines/{courseId}`: the route map of one course with the learner's position. */
export interface LineMap {
  courseId: string;
  /** Null when the catalog couldn't be reached (`missing` has `catalog`). */
  course: LineCourse | null;
  /** Null when the learner's progress couldn't be loaded (`missing` has `learner`). */
  summary: LineSummary | null;
  zones: Zone[];
  missing: LineSource[];
}

export interface Zone {
  id: string;
  number: number;
  /** In the course language: "Erste Schritte". */
  title: string;
  stations: Station[];
}

export interface Station {
  id: string;
  /** Position on the whole line, from 1. */
  number: number;
  /** In the course language: "Am Bahnhof". */
  name: string;
  /** What the station teaches, in the UI language. */
  subtitle: string;
  minutes: number;
  /** 0 for exams. */
  newWords: number;
  exam: boolean;
  /** Null when the learner's progress couldn't be loaded. */
  state: StationState | null;
}

/** A word a station introduces. `article` only for German nouns. */
export interface StationWord {
  id: string;
  article: GermanArticle | null;
  lemma: string;
}

/** `GET /api/catalog/stations/{id}`: what the station panel shows. */
export interface StationDetail {
  id: string;
  courseId: string;
  zone: { id: string; number: number; title: string };
  number: number;
  name: string;
  subtitle: string;
  exam: boolean;
  minutes: number;
  newWords: number;
  /** Exercises in a lesson; questions drawn for an exam. */
  questions: number;
  xp: number;
  /** Share needed to pass an exam (0.8); null for lessons. */
  passMark: number | null;
  /** In the UI language. */
  description: string;
  /** The drill a lesson ends with (`speaking`, `listening`). */
  drill: string | null;
  words: StationWord[];
}
