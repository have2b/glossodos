import { DE_A1, EN_B1 } from '../../../core/api/fixtures/courses.fixtures';
import type { HomeData } from '../../../core/api/models';

/** The sample's Home page, on Tuesday 1 December 2026. */
export const HOME_FIXTURE: HomeData = {
  greeting: {
    date: '2026-12-01',
    salutation: 'Guten Morgen',
    firstName: 'Long',
    motivation: { kind: 'interchangeSoon', stations: 2 },
  },
  nextStation: {
    course: DE_A1,
    zone: 2,
    station: {
      id: 'de-a1-am-bahnhof',
      name: 'Am Bahnhof',
      ipa: '[am ˈbaːnˌhoːf]',
      translation: 'At the train station',
      minutes: 6,
      newWords: 12,
      drill: 'speaking',
    },
    track: [
      { id: 'de-a1-zahlen', name: 'Zahlen' },
      { id: 'de-a1-pruefung-1', name: 'Prüfung 1', exam: true },
      { id: 'de-a1-im-cafe', name: 'Im Café' },
      { id: 'de-a1-am-bahnhof', name: 'Am Bahnhof' },
      { id: 'de-a1-einkaufen', name: 'Einkaufen' },
      { id: 'de-a1-pruefung-2', name: 'Prüfung 2', exam: true },
    ],
    current: 3,
    interchange: { name: 'Prüfung 2', stops: 2 },
  },
  goal: {
    xp: 30,
    target: 50,
    week: [
      { date: '2026-11-30', state: 'done' },
      { date: '2026-12-01', state: 'today' },
      { date: '2026-12-02', state: 'future' },
      { date: '2026-12-03', state: 'future' },
      { date: '2026-12-04', state: 'future' },
      { date: '2026-12-05', state: 'future' },
      { date: '2026-12-06', state: 'future' },
    ],
  },
  review: { due: 24, review: 18, new: 6, minutes: 7 },
  wordOfDay: {
    id: 'de-haltestelle',
    course: DE_A1,
    article: 'die',
    word: 'Haltestelle',
    ipa: '[ˈhaltəˌʃtɛlə]',
    translation: 'the stop (bus, tram)',
    example: 'Wo ist die nächste Haltestelle?',
    exampleTranslation: 'Where is the nearest stop?',
    forms: [
      { kind: 'plural', value: 'die Haltestellen' },
      { kind: 'builtFrom', value: 'halten (to stop) + die Stelle (place)' },
    ],
    audioUrl: null,
    inDeck: false,
  },
  lines: {
    enrolled: [
      { course: DE_A1, station: 24, stations: 40, next: 'Am Bahnhof', percent: 60 },
      { course: EN_B1, station: 7, stations: 38, next: 'Phrasal verbs at work', percent: 18 },
    ],
    more: { examples: ['Español', 'Français', '日本語'], count: 9 },
  },
  week: [
    { date: '2026-11-30', xp: 52 },
    { date: '2026-12-01', xp: 30 },
    { date: '2026-12-02', xp: 0 },
    { date: '2026-12-03', xp: 0 },
    { date: '2026-12-04', xp: 0 },
    { date: '2026-12-05', xp: 0 },
    { date: '2026-12-06', xp: 0 },
  ],
  missing: [],
};
