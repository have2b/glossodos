import type { PracticeSession, Question } from '../../../core/api/models';

/** What only the server knows: the right answer per question, and the note shown after it. */
export interface QuestionKey {
  /** Option index for choice questions; the words in order for build questions. */
  answer: number | string[];
  note: string;
}

/** The sample's quiz for Am Bahnhof. */
export const PRACTICE_QUESTIONS_FIXTURE: { question: Question; key: QuestionKey }[] = [
  {
    question: {
      type: 'choice',
      kind: 'translate',
      prompt: 'the ticket',
      options: ['die Fahrkarte', 'der Fahrplan', 'die Haltestelle', 'der Bahnsteig'],
    },
    key: { answer: 0, note: 'die Fahrkarte · Fahr (ride) + Karte (card)' },
  },
  {
    question: {
      type: 'choice',
      kind: 'gap',
      prompt: 'Ich ___ eine Fahrkarte nach Berlin.',
      hint: 'I would like a ticket to Berlin.',
      options: ['möchte', 'möchten', 'mag', 'magst'],
    },
    key: { answer: 0, note: 'ich möchte, du möchtest, wir möchten' },
  },
  {
    question: {
      type: 'build',
      kind: 'build',
      prompt: 'When does the train leave?',
      tokens: ['fährt', 'der', 'Wann', 'ab', 'Zug', '?'],
    },
    key: {
      answer: ['Wann', 'fährt', 'der', 'Zug', 'ab', '?'],
      note: 'abfahren is separable: the "ab" goes to the end.',
    },
  },
  {
    question: {
      type: 'choice',
      kind: 'article',
      prompt: '___ Gleis',
      hint: 'the platform',
      options: ['der', 'die', 'das'],
    },
    key: { answer: 2, note: 'das Gleis, die Gleise' },
  },
  {
    question: {
      type: 'choice',
      kind: 'listen',
      prompt: '„Der Zug hat zehn Minuten Verspätung.“',
      hint: 'Listen, then choose the meaning.',
      audio: true,
      options: [
        'The train is ten minutes late.',
        'The train leaves in ten minutes.',
        'The train stops for ten minutes.',
        'The next train is in ten minutes.',
      ],
    },
    key: { answer: 0, note: 'die Verspätung = the delay' },
  },
];

export const PRACTICE_SESSION_FIXTURE: PracticeSession = {
  id: 'session-fixture',
  station: { id: 'de-a1-am-bahnhof', name: 'Am Bahnhof' },
  questions: PRACTICE_QUESTIONS_FIXTURE.map((q) => q.question),
};

/** XP for finishing a station, the sample's time, and the station after Am Bahnhof. */
export const PRACTICE_RESULT_FIXTURE = {
  xp: 20,
  durationSec: 4 * 60 + 12,
  nextStationId: 'de-a1-einkaufen',
};
