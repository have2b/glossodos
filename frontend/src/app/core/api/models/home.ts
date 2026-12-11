import type { CourseRef, GermanArticle, IsoDate, TrackStop, WordForm } from './common';
import type { WeekDay, XpDay } from './progress';

/** `GET /api/home`. Each part is null when its service didn't answer in time; `missing` names those. */
export interface HomeData {
  greeting: Greeting;
  nextStation: NextStation | null;
  goal: DailyGoal | null;
  review: ReviewDue | null;
  wordOfDay: WordOfDay | null;
  lines: HomeLines | null;
  week: XpDay[] | null;
  missing: string[];
}

export interface Greeting {
  /** Today in the learner's timezone. */
  date: IsoDate;
  /** In the course language ("Guten Morgen"): lesson content, not UI text. */
  salutation: string;
  firstName: string;
  /** The line under the greeting, as a code; the page writes the localized sentence. */
  motivation:
    { kind: 'interchangeSoon'; stations: number } | { kind: 'keepStreak'; stations?: null };
}

export interface NextStation {
  course: CourseRef;
  zone: number;
  station: {
    id: string;
    name: string;
    ipa?: string;
    /** The station's subtitle in the UI language. */
    translation: string;
    minutes: number;
    newWords: number;
    drill?: 'speaking' | 'listening';
  };
  /** Neighbouring stops for the track, and the index of `station` among them. */
  track: TrackStop[];
  current: number;
  /** The next interchange (exam) and how many stops away it is. */
  interchange: { name: string; stops: number } | null;
}

export interface DailyGoal {
  xp: number;
  target: number;
  week: WeekDay[];
}

export interface ReviewDue {
  due: number;
  review: number;
  new: number;
  minutes: number;
}

export interface WordOfDay {
  id: string;
  /** The course in the word's language; null when catalog's course list didn't load. */
  course: CourseRef | null;
  article?: GermanArticle | null;
  word: string;
  ipa: string | null;
  translation: string | null;
  example: string | null;
  exampleTranslation: string | null;
  forms: WordForm[];
  audioUrl: string | null;
  /** Already in the learner's review deck; null when review didn't answer. */
  inDeck: boolean | null;
}

export interface HomeLines {
  enrolled: {
    course: CourseRef;
    station: number;
    stations: number;
    next: string | null;
    percent: number;
  }[];
  /** For "Start a new line": a few course names, and how many more there are. */
  more: { examples: string[]; count: number };
}
