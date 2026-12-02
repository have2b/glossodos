import { DE_A1, EN_B1 } from '../../../core/api/fixtures/courses.fixtures';
import type { CourseRef, LineMap, Station, StationDetail, Zone } from '../../../core/api/models';

/** [name, description, minutes, new words, exam?], as in the sample. */
type StationRow = [string, string, number, number, ('exam' | undefined)?];

/** Builds a line from the sample's compact rows; stations before `now` are done, after it locked. */
function line(
  course: CourseRef,
  summary: LineMap['summary'],
  now: string,
  zones: [title: string, rows: StationRow[]][],
): LineMap {
  let seen = false;
  return {
    course,
    summary,
    zones: zones.map(([title, rows], z): Zone => ({
      id: `${course.id}-zone-${z + 1}`,
      number: z + 1,
      title,
      stations: rows.map(([name, description, minutes, newWords, exam]): Station => {
        const isNow = name === now;
        if (isNow) seen = true;
        return {
          id: stationId(course, name),
          name,
          description,
          minutes,
          newWords,
          exam: exam === 'exam',
          state: isNow ? 'now' : seen ? 'locked' : 'done',
        };
      }),
    })),
  };
}

/** "Am Bahnhof" → "de-a1-am-bahnhof". */
function stationId(course: CourseRef, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${course.id}-${slug}`;
}

export const ENROLLMENTS_FIXTURE: CourseRef[] = [DE_A1, EN_B1];

export const LINES_FIXTURE: Record<string, LineMap> = {
  [DE_A1.id]: line(
    DE_A1,
    {
      stationsDone: 24,
      stations: 40,
      interchangesPassed: 2,
      interchanges: 4,
      stopsToNextLevel: 16,
      nextLevel: 'A2',
      seconds: 11 * 3600 + 5 * 60,
    },
    'Am Bahnhof',
    [
      [
        'Erste Schritte',
        [
          ['Hallo!', 'Greetings', 5, 8],
          ['Ich heiße…', 'Introducing yourself', 6, 10],
          ['Zahlen', 'Numbers 0–100', 7, 14],
          ['Prüfung 1', 'Zone 1 test', 12, 0, 'exam'],
        ],
      ],
      [
        'Unterwegs',
        [
          ['Im Café', 'Ordering a drink', 6, 11],
          ['Am Bahnhof', 'At the train station', 6, 12],
          ['Einkaufen', 'Shopping for groceries', 7, 13],
          ['Prüfung 2', 'Zone 2 test', 14, 0, 'exam'],
        ],
      ],
      [
        'Zu Hause',
        [
          ['Meine Wohnung', 'Rooms and furniture', 7, 15],
          ['Der Alltag', 'Daily routine, separable verbs', 8, 12],
          ['Prüfung 3', 'Zone 3 test', 14, 0, 'exam'],
        ],
      ],
    ],
  ),
  [EN_B1.id]: line(
    EN_B1,
    {
      stationsDone: 7,
      stations: 38,
      interchangesPassed: 0,
      interchanges: 4,
      stopsToNextLevel: 31,
      nextLevel: 'B2',
      seconds: 3 * 3600 + 15 * 60,
    },
    'Phrasal verbs at work',
    [
      [
        'At work',
        [
          ['Small talk', 'Starting conversations', 6, 10],
          ['Emails that work', 'Formal and informal tone', 8, 12],
          ['Phrasal verbs at work', 'Set up, follow up, carry on', 7, 14],
          ['Meetings', 'Agreeing and disagreeing', 8, 12],
          ['Interchange 1', 'Zone 1 test', 15, 0, 'exam'],
        ],
      ],
      [
        'Travel',
        [
          ['At the airport', 'Check-in and security', 6, 13],
          ['Giving directions', 'Prepositions of place', 7, 11],
          ['Interchange 2', 'Zone 2 test', 15, 0, 'exam'],
        ],
      ],
    ],
  ),
};

/** Only Am Bahnhof has words in the sample; other stations get none. */
export const STATION_WORDS_FIXTURE: Record<string, StationDetail['words']> = {
  'de-a1-am-bahnhof': [
    { article: 'die', word: 'Fahrkarte' },
    { article: 'das', word: 'Gleis' },
    { article: 'der', word: 'Zug' },
    { word: 'umsteigen' },
    { word: 'abfahren' },
    { article: 'die', word: 'Verspätung' },
  ],
};
