import type { CourseRef, GermanArticle, IsoDate, TrackStop, WordForm } from './common';
import type { WeekDay, XpDay } from './progress';

/** `GET /api/home` (phase 5). Each part is null when its service didn't answer in time. */
export interface HomeData {
  greeting: Greeting;
  nextStation: NextStation | null;
  goal: DailyGoal | null;
  review: ReviewDue | null;
  wordOfDay: WordOfDay | null;
  lines: HomeLines | null;
  week: XpDay[] | null;
}

export interface Greeting {
  /** Today in the learner's timezone. */
  date: IsoDate;
  /** In the course language ("Guten Morgen"): lesson content, not UI text. */
  salutation: string;
  firstName: string;
  /** The line under the greeting, as a code; the page writes the localized sentence. */
  motivation: { kind: 'interchangeSoon'; stations: number } | { kind: 'keepStreak' };
}

export interface NextStation {
  course: CourseRef;
  zone: number;
  station: {
    id: string;
    name: string;
    ipa: string;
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
  course: CourseRef;
  zone: number;
  article?: GermanArticle;
  word: string;
  ipa: string;
  translation: string;
  example: string;
  exampleTranslation: string;
  forms: WordForm[];
  /** Already in the learner's review deck. */
  inDeck: boolean;
}

export interface HomeLines {
  enrolled: {
    course: CourseRef;
    station: number;
    stations: number;
    next: string;
    percent: number;
  }[];
  /** For "Start a new line": a few course names, and how many more there are. */
  more: { examples: string[]; count: number };
}
