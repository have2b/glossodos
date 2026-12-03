import { DE_A1, EN_B1 } from '../../../core/api/fixtures/courses.fixtures';
import type {
  CatalogCourse,
  CourseRef,
  Enrollment,
  LineCourse,
  LineMap,
  Station,
  StationDetail,
  Zone,
} from '../../../core/api/models';

// The sample's two lines in the shapes the API returns: test data for the Lines page.

/** [name, subtitle, minutes, new words, exam?], as in the sample. */
type StationRow = [string, string, number, number, ('exam' | undefined)?];

const DE_A1_COURSE: LineCourse = { ...DE_A1, nextLevel: 'A2', tag: 'A1', targetLanguage: 'de' };
const EN_B1_COURSE: LineCourse = { ...EN_B1, nextLevel: 'B2', tag: 'B1', targetLanguage: 'en' };

/** Builds a line from the sample's compact rows; stations before `now` are done, after it locked. */
function line(
  course: LineCourse,
  summary: NonNullable<LineMap['summary']>,
  now: string,
  zones: [title: string, rows: StationRow[]][],
): LineMap {
  let seen = false;
  let number = 0;
  return {
    courseId: course.id,
    course,
    summary,
    missing: [],
    zones: zones.map(([title, rows], z): Zone => ({
      id: `${course.id}-zone-${z + 1}`,
      number: z + 1,
      title,
      stations: rows.map(([name, subtitle, minutes, newWords, exam]): Station => {
        const isNow = name === now;
        if (isNow) seen = true;
        return {
          id: stationId(course, name),
          number: ++number,
          name,
          subtitle,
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

export const CATALOG_COURSES_FIXTURE: CatalogCourse[] = [
  { ...DE_A1_COURSE, zones: 3, stations: 11 },
  { ...EN_B1_COURSE, zones: 2, stations: 8 },
];

/** Both lines, Deutsch most recently active. */
export const ENROLLMENTS_FIXTURE: Enrollment[] = [
  {
    courseId: DE_A1.id,
    currentStationId: 'de-a1-am-bahnhof',
    status: 'active',
    enrolledAt: '2026-09-01T08:00:00Z',
    lastActiveAt: '2026-12-01T07:30:00Z',
  },
  {
    courseId: EN_B1.id,
    currentStationId: 'en-b1-phrasal-verbs-at-work',
    status: 'active',
    enrolledAt: '2026-10-12T18:00:00Z',
    lastActiveAt: '2026-11-28T19:10:00Z',
  },
];

/** The enrolled courses as the page lists them. */
export const ENROLLED_COURSES_FIXTURE: CourseRef[] = [DE_A1, EN_B1];

export const LINES_FIXTURE: Record<string, LineMap> = {
  [DE_A1.id]: line(
    DE_A1_COURSE,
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
    EN_B1_COURSE,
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
const STATION_WORDS: Record<string, StationDetail['words']> = {
  'de-a1-am-bahnhof': [
    { id: 'de-fahrkarte', article: 'die', lemma: 'Fahrkarte' },
    { id: 'de-gleis', article: 'das', lemma: 'Gleis' },
    { id: 'de-zug', article: 'der', lemma: 'Zug' },
    { id: 'de-umsteigen', article: null, lemma: 'umsteigen' },
    { id: 'de-abfahren', article: null, lemma: 'abfahren' },
    { id: 'de-verspaetung', article: 'die', lemma: 'Verspätung' },
  ],
};

const LESSON_DESCRIPTION =
  'Buy a ticket, find your platform and ask when the next train leaves. Ends with a short speaking drill.';
const EXAM_DESCRIPTION =
  'An interchange checks everything from this zone. Pass with 80% to open the next zone and earn a ticket.';

/** `GET /api/catalog/stations/{id}` for a station of the fixture lines, or undefined. */
export function stationDetailFixture(stationId: string): StationDetail | undefined {
  for (const map of Object.values(LINES_FIXTURE)) {
    for (const zone of map.zones) {
      const station = zone.stations.find((s) => s.id === stationId);
      if (!station) continue;
      return {
        id: station.id,
        courseId: map.courseId,
        zone: { id: zone.id, number: zone.number, title: zone.title },
        number: station.number,
        name: station.name,
        subtitle: station.subtitle,
        exam: station.exam,
        minutes: station.minutes,
        newWords: station.newWords,
        questions: station.exam ? 20 : 7,
        xp: station.exam ? 50 : 20,
        passMark: station.exam ? 0.8 : null,
        description: station.exam ? EXAM_DESCRIPTION : LESSON_DESCRIPTION,
        drill: station.exam ? null : 'speaking',
        words: STATION_WORDS[station.id] ?? [],
      };
    }
  }
  return undefined;
}
