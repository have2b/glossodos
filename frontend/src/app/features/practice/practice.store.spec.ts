import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import type { AnswerResult, PracticeSession } from '../../core/api/models';
import {
  PRACTICE_KEYS_FIXTURE,
  PRACTICE_RESULT_FIXTURE,
  PRACTICE_SESSION_FIXTURE,
  wrongResult,
} from './data/practice.fixtures';
import { PracticeService } from './data/practice.service';
import { PracticeStore } from './practice.store';

/** A practice API that answers from the fixtures, recording what it was asked. */
class FakeApi {
  calls: string[] = [];
  session: PracticeSession = PRACTICE_SESSION_FIXTURE;
  next: string | null = 'de-a1-am-bahnhof';
  answerWith: (n: number) => Observable<AnswerResult> = (n) => of(PRACTICE_KEYS_FIXTURE[n].result);
  startWith: () => Observable<PracticeSession> = () => of(this.session);
  finishWith = () => of(PRACTICE_RESULT_FIXTURE);

  start(id: string) {
    this.calls.push(`start ${id}`);
    return this.startWith();
  }
  placement(course: string) {
    this.calls.push(`placement ${course}`);
    return this.startWith();
  }
  load(id: string) {
    this.calls.push(`load ${id}`);
    return of(this.session);
  }
  answer(_: string, n: number, answer: unknown) {
    this.calls.push(`answer ${n} ${JSON.stringify(answer)}`);
    return this.answerWith(n);
  }
  skip(_: string, n: number) {
    this.calls.push(`skip ${n}`);
    return of({ ...wrongResult(n), skipped: true });
  }
  finish() {
    this.calls.push('finish');
    return this.finishWith();
  }
  abandon() {
    this.calls.push('abandon');
    return of(undefined);
  }
  nextStation() {
    this.calls.push('next');
    return of(this.next);
  }
}

describe('PracticeStore', () => {
  let api: FakeApi;
  let store: PracticeStore;

  beforeEach(() => {
    api = new FakeApi();
    TestBed.configureTestingModule({
      providers: [PracticeStore, { provide: PracticeService, useValue: api }],
    });
    store = TestBed.inject(PracticeStore);
  });

  it('starts at the first question with nothing picked', async () => {
    await store.start('de-a1-am-bahnhof');

    expect(store.phase()).toBe('answering');
    expect(store.question()?.n).toBe(0);
    expect(store.total()).toBe(5);
    expect(store.canCheck()).toBe(false);
    expect(store.started()).toBe(false);
  });

  it('checks a choice, shows the feedback, and goes on', async () => {
    await store.start('de-a1-am-bahnhof');
    store.select(0);
    expect(store.canCheck()).toBe(true);

    await store.check();
    expect(api.calls).toContain('answer 0 {"choice":0}');
    expect(store.phase()).toBe('checked');
    expect(store.feedback()?.correct).toBe(true);
    expect(store.xp()).toBe(4);

    // Locked while the feedback shows.
    store.select(2);
    expect(store.selection()).toBe(0);

    await store.continue();
    expect(store.phase()).toBe('answering');
    expect(store.index()).toBe(1);
    expect(store.selection()).toBeNull();
    expect(store.feedback()).toBeNull();
  });

  it('builds a sentence word by word and takes words back', async () => {
    api.session = { ...PRACTICE_SESSION_FIXTURE, position: 2, answered: answered(2) };
    await store.start('de-a1-am-bahnhof');
    expect(store.question()?.kind).toBe('build');

    for (const i of [2, 0, 4]) store.place(i);
    store.place(2); // already on the line
    expect(store.built()).toEqual([2, 0, 4]);

    store.unplace(1);
    expect(store.built()).toEqual([2, 4]);

    store.unplace(1);
    for (const i of [0, 1, 4, 3, 5]) store.place(i);
    await store.check();
    expect(api.calls).toContain('answer 2 {"tokens":[2,0,1,4,3,5]}');
  });

  it('sends what was heard for a speaking drill', async () => {
    const speak = {
      n: 0,
      exerciseId: 'de-a1-am-bahnhof-8',
      kind: 'speak' as const,
      skill: 'speaking' as const,
      instruction: 'Say it out loud',
      text: 'Der Zug ist pünktlich.',
      hint: 'The train is on time.',
      options: [],
    };
    api.session = { ...PRACTICE_SESSION_FIXTURE, questions: [speak] };
    await store.start('de-a1-am-bahnhof');
    expect(store.canCheck()).toBe(false);

    store.say('der Zug ist pünklich');
    store.say(' der Zug ist pünktlich ');
    expect(store.canCheck()).toBe(true);
    await store.check();
    expect(api.calls).toContain('answer 0 {"transcript":"der Zug ist pünktlich"}');
  });

  it('counts a skip as wrong and still shows the answer', async () => {
    await store.start('de-a1-am-bahnhof');
    await store.skip();

    expect(store.feedback()).toMatchObject({ correct: false, skipped: true });
    expect(store.feedback()?.correctAnswer).toBe('die Fahrkarte');
    expect(store.xp()).toBe(0);
  });

  it('finishes after the last question', async () => {
    api.session = { ...PRACTICE_SESSION_FIXTURE, position: 4, answered: answered(4) };
    await store.start('de-a1-am-bahnhof');
    store.select(0);
    await store.check();
    await store.continue();

    expect(api.calls.at(-1)).toBe('finish');
    expect(store.phase()).toBe('finished');
    expect(store.result()?.nextStation?.id).toBe('de-a1-einkaufen');
  });

  it('resumes a session where it was, with its earlier results', async () => {
    api.session = { ...PRACTICE_SESSION_FIXTURE, position: 3, answered: answered(3) };
    await store.start('de-a1-am-bahnhof');

    expect(store.index()).toBe(3);
    expect(store.results().length).toBe(3);
    expect(store.xp()).toBe(12);
    expect(store.started()).toBe(true);
  });

  it('finishes at once when every question was answered before a reload', async () => {
    api.session = { ...PRACTICE_SESSION_FIXTURE, position: 5, answered: answered(5) };
    await store.start('de-a1-am-bahnhof');
    await Promise.resolve();

    expect(api.calls).toContain('finish');
    expect(store.phase()).toBe('finished');
  });

  it('starts "you are here" without a station, and reports when there is no line', async () => {
    await store.start(null);
    expect(api.calls.slice(0, 2)).toEqual(['next', 'start de-a1-am-bahnhof']);

    api.next = null;
    await store.start(null);
    expect(store.phase()).toBe('error');
    expect(store.problem()).toBe('no-line');
  });

  it('turns locked and unknown stations into problems', async () => {
    api.startWith = () => throwError(() => new ApiError('forbidden', 403, 'x', 'locked'));
    await store.start('de-a1-zahlen');
    expect(store.problem()).toBe('locked');

    api.startWith = () => throwError(() => new ApiError('not-found', 404, 'x', 'unknown-station'));
    await store.start('de-a1-nowhere');
    expect(store.problem()).toBe('unknown-station');

    api.startWith = () => throwError(() => new ApiError('network', 0, 'x'));
    await store.start('de-a1-hallo');
    expect(store.problem()).toBe('failed');
  });

  it('keeps the answer when checking fails, so it can be sent again', async () => {
    await store.start('de-a1-am-bahnhof');
    store.select(1);
    api.answerWith = () => throwError(() => new ApiError('network', 0, 'x'));

    await store.check();
    expect(store.phase()).toBe('answering');
    expect(store.actionFailed()).toBe(true);
    expect(store.selection()).toBe(1);
  });

  it('takes the server state after a conflict (answered in another tab)', async () => {
    await store.start('de-a1-am-bahnhof');
    store.select(0);
    api.answerWith = () => throwError(() => new ApiError('conflict', 409, 'x', 'already-answered'));
    api.session = { ...PRACTICE_SESSION_FIXTURE, position: 1, answered: answered(1) };

    await store.check();
    expect(api.calls).toContain(`load ${PRACTICE_SESSION_FIXTURE.id}`);
    expect(store.index()).toBe(1);
    expect(store.phase()).toBe('answering');
  });

  it('abandons only an unfinished session', async () => {
    await store.start('de-a1-am-bahnhof');
    await store.abandon();
    expect(api.calls).toContain('abandon');
  });
});

/** The first `count` questions, answered right. */
function answered(count: number): AnswerResult[] {
  return PRACTICE_KEYS_FIXTURE.slice(0, count).map((k) => k.result);
}

describe('PracticeStore placement tests', () => {
  let api: FakeApi;
  let store: PracticeStore;

  beforeEach(() => {
    api = new FakeApi();
    TestBed.configureTestingModule({
      providers: [PracticeStore, { provide: PracticeService, useValue: api }],
    });
    store = TestBed.inject(PracticeStore);
  });

  it('starts one like any session', async () => {
    api.session = { ...PRACTICE_SESSION_FIXTURE, kind: 'placement' };

    await store.startPlacement('de-a1');

    expect(api.calls).toEqual(['placement de-a1']);
    expect(store.phase()).toBe('answering');
    expect(store.session()?.kind).toBe('placement');
  });

  it('says when it is closed', async () => {
    api.startWith = () =>
      throwError(() => new ApiError('forbidden', 403, 'no', 'placement-closed'));

    await store.startPlacement('de-a1');

    expect(store.phase()).toBe('error');
    expect(store.problem()).toBe('placement-closed');
  });
});
