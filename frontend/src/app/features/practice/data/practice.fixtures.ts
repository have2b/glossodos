import type {
  Answer,
  AnswerResult,
  PracticeSession,
  Question,
  SessionResult,
} from '../../../core/api/models';

/** The sample's quiz for Am Bahnhof, as the server sends it (no answers). */
export const PRACTICE_QUESTIONS_FIXTURE: Question[] = [
  {
    n: 0,
    exerciseId: 'de-a1-am-bahnhof-1',
    kind: 'choice',
    skill: 'reading',
    instruction: 'How do you say "the ticket"?',
    text: null,
    hint: null,
    options: ['die Fahrkarte', 'der Fahrplan', 'die Haltestelle', 'der Bahnsteig'],
  },
  {
    n: 1,
    exerciseId: 'de-a1-am-bahnhof-2',
    kind: 'gap',
    skill: 'writing',
    instruction: 'Fill the gap',
    text: 'Ich ___ eine Fahrkarte nach Berlin.',
    hint: 'I would like a ticket to Berlin.',
    options: ['möchte', 'möchten', 'mag', 'magst'],
  },
  {
    n: 2,
    exerciseId: 'de-a1-am-bahnhof-3',
    kind: 'build',
    skill: 'writing',
    instruction: 'Build the sentence: "When does the train leave?"',
    text: null,
    hint: null,
    options: ['fährt', 'der', 'Wann', 'ab', 'Zug', '?'],
  },
  {
    n: 3,
    exerciseId: 'de-a1-am-bahnhof-4',
    kind: 'article',
    skill: 'writing',
    instruction: 'Pick the article',
    text: '___ Gleis',
    hint: 'the platform',
    options: ['der', 'die', 'das'],
  },
  {
    n: 4,
    exerciseId: 'de-a1-am-bahnhof-5',
    kind: 'listen',
    skill: 'listening',
    instruction: 'What did you hear?',
    // The clip stands in for the sentence, which comes with the answer result.
    text: null,
    hint: null,
    options: [
      'The train is ten minutes late.',
      'The train leaves in ten minutes.',
      'The train stops for ten minutes.',
      'The next train is in ten minutes.',
    ],
    audioUrl: 'https://audio.example/7c2e9a41d0b35f68e1a4c9b2.mp3',
  },
];

/** The right answer per question, and what the server says for it. */
export const PRACTICE_KEYS_FIXTURE: { answer: Answer; result: AnswerResult }[] = [
  {
    answer: { choice: 0 },
    result: right('die Fahrkarte', 'die Fahrkarte · Fahr (ride) + Karte (card)'),
  },
  { answer: { choice: 0 }, result: right('möchte', 'ich möchte, du möchtest, wir möchten') },
  {
    answer: { tokens: [2, 0, 1, 4, 3, 5] },
    result: right('Wann fährt der Zug ab?', 'abfahren is separable: the "ab" goes to the end.'),
  },
  { answer: { choice: 2 }, result: right('das', 'das Gleis, die Gleise') },
  {
    answer: { choice: 0 },
    result: {
      ...right('The train is ten minutes late.', null),
      transcript: 'Der Zug hat zehn Minuten Verspätung.',
    },
  },
];

function right(correctAnswer: string, note: string | null): AnswerResult {
  return { correct: true, skipped: false, correctAnswer, note };
}

/** A wrong answer to question `n`. */
export function wrongResult(n: number): AnswerResult {
  return { ...PRACTICE_KEYS_FIXTURE[n].result, correct: false };
}

export const PRACTICE_SESSION_FIXTURE: PracticeSession = {
  id: '0193a5f0-0000-7000-8000-000000000001',
  kind: 'lesson',
  status: 'active',
  station: {
    id: 'de-a1-am-bahnhof',
    courseId: 'de-a1',
    zoneId: 'de-a1-zone-2',
    number: 6,
    name: 'Am Bahnhof',
    xp: 20,
    passMark: null,
  },
  questions: PRACTICE_QUESTIONS_FIXTURE,
  answered: [],
  position: 0,
  xp: 0,
  startedAt: '2026-12-04T10:00:00Z',
  result: null,
};

/** The sample's result screen: 4 of 5, 20 XP, 4:12, next stop Einkaufen. */
export const PRACTICE_RESULT_FIXTURE: SessionResult = {
  correct: 4,
  total: 5,
  xp: 20,
  durationSec: 4 * 60 + 12,
  passed: null,
  nextStation: { id: 'de-a1-einkaufen', name: 'Einkaufen' },
};
