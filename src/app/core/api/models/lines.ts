import type { CefrLevel, CourseRef, WordRef } from './common';

export type StationState = 'done' | 'now' | 'locked';

/** `GET /api/lines/{courseId}` (phase 2): the route map of one course. */
export interface LineMap {
  course: CourseRef;
  summary: {
    stationsDone: number;
    stations: number;
    interchangesPassed: number;
    interchanges: number;
    stopsToNextLevel: number;
    nextLevel: CefrLevel;
    /** Time spent on this line (from phase 5), null until known. */
    seconds: number | null;
  };
  zones: Zone[];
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
  name: string;
  /** What the station teaches, in the UI language. */
  description: string;
  minutes: number;
  newWords: number;
  exam: boolean;
  state: StationState;
}

/** `GET /api/catalog/stations/{id}` (phase 2). */
export interface StationDetail {
  id: string;
  /** Exams have a question count instead of words. */
  questions: number | null;
  xp: number;
  words: WordRef[];
}
