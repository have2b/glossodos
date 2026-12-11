import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import {
  XP_PER_CORRECT,
  type Answer,
  type AnswerResult,
  type PracticeSession,
  type SessionResult,
} from '../../core/api/models';
import { PracticeService } from './data/practice.service';

/**
 * - `loading`: starting or resuming the session
 * - `answering`: a question is open; `checking` while its answer is being graded
 * - `checked`: the feedback is showing, Continue goes on
 * - `finishing` → `finished`: the result screen
 * - `error`: see `problem`
 */
export type PracticePhase =
  'loading' | 'answering' | 'checking' | 'checked' | 'finishing' | 'finished' | 'error';

/** Why the session can't go on. */
export type PracticeProblem =
  'locked' | 'not-enrolled' | 'unknown-station' | 'no-line' | 'placement-closed' | 'failed';

/**
 * One practice session as a signal state machine. Provided by the Practice page, so each visit
 * starts fresh. The server grades and keeps the position, so a reload resumes where it was.
 */
@Injectable()
export class PracticeStore {
  private readonly api = inject(PracticeService);

  readonly phase = signal<PracticePhase>('loading');
  readonly problem = signal<PracticeProblem | null>(null);
  readonly session = signal<PracticeSession | null>(null);
  /** The open question. */
  readonly index = signal(0);
  /** Chosen option of a choice question. */
  readonly selection = signal<number | null>(null);
  /** Word-bank indexes placed on the answer line, in order. */
  readonly built = signal<number[]>([]);
  /** What the speech recognizer heard, for a speaking drill. */
  readonly spoken = signal<string | null>(null);
  /** Results of the questions answered so far, in order. */
  readonly results = signal<AnswerResult[]>([]);
  readonly result = signal<SessionResult | null>(null);
  /** An action failed but the session can go on (e.g. the network dropped while checking). */
  readonly actionFailed = signal(false);

  readonly question = computed(() => this.session()?.questions[this.index()] ?? null);
  readonly total = computed(() => this.session()?.questions.length ?? 0);
  /** Feedback for the open question, once checked. */
  readonly feedback = computed(() =>
    this.phase() === 'checked' ? (this.results()[this.index()] ?? null) : null,
  );
  readonly xp = computed(() => this.results().filter((r) => r.correct).length * XP_PER_CORRECT);
  readonly canCheck = computed(() => {
    const q = this.question();
    if (!q || this.phase() !== 'answering') return false;
    if (q.kind === 'build') return this.built().length > 0;
    if (q.kind === 'speak') return !!this.spoken()?.trim();
    return this.selection() !== null;
  });
  /** Answered something already, so closing loses progress. */
  readonly started = computed(() => this.results().length > 0 || this.phase() === 'checking');

  /** Starts `stationId`, or "you are here" on the learner's line when there is none. */
  async start(stationId: string | null): Promise<void> {
    this.reset();
    try {
      const id = stationId ?? (await firstValueFrom(this.api.nextStation()));
      if (!id) {
        this.fail('no-line');
        return;
      }
      this.adopt(await firstValueFrom(this.api.start(id)));
    } catch (error) {
      this.fail(problemOf(error));
    }
  }

  /** Starts (or resumes) the placement test of `courseId`. */
  async startPlacement(courseId: string): Promise<void> {
    this.reset();
    try {
      this.adopt(await firstValueFrom(this.api.placement(courseId)));
    } catch (error) {
      this.fail(problemOf(error));
    }
  }

  select(option: number): void {
    if (this.phase() === 'answering') this.selection.set(option);
  }

  /** A speaking drill's answer: what the recognizer heard (said again, it replaces the last). */
  say(transcript: string): void {
    if (this.phase() === 'answering') this.spoken.set(transcript);
  }

  /** Puts word-bank token `i` at the end of the answer line. */
  place(i: number): void {
    if (this.phase() !== 'answering' || this.built().includes(i)) return;
    this.built.update((b) => [...b, i]);
  }

  /** Takes the word at `position` off the answer line (back into its gap in the bank). */
  unplace(position: number): void {
    if (this.phase() !== 'answering') return;
    this.built.update((b) => b.filter((_, p) => p !== position));
  }

  check(): Promise<void> {
    const q = this.question();
    if (!this.canCheck() || !q) return Promise.resolve();
    const answer: Answer =
      q.kind === 'build'
        ? { tokens: this.built() }
        : q.kind === 'speak'
          ? { transcript: this.spoken()!.trim() }
          : { choice: this.selection()! };
    return this.grade((session) => this.api.answer(session, this.index(), answer));
  }

  skip(): Promise<void> {
    if (this.phase() !== 'answering') return Promise.resolve();
    return this.grade((session) => this.api.skip(session, this.index()));
  }

  /** After the feedback: the next question, or the result once every question is answered. */
  async continue(): Promise<void> {
    if (this.phase() !== 'checked') return;
    if (this.index() + 1 < this.total()) {
      this.index.update((i) => i + 1);
      this.clearAnswer();
      this.phase.set('answering');
    } else {
      await this.finish();
    }
  }

  /** The close button mid-session: the server forgets the session. */
  async abandon(): Promise<void> {
    const session = this.session();
    if (!session || this.phase() === 'finished') return;
    try {
      await firstValueFrom(this.api.abandon(session.id));
    } catch {
      // Leaving anyway; a forgotten session is abandoned after a day.
    }
  }

  private async grade(
    call: (session: string) => ReturnType<PracticeService['skip']>,
  ): Promise<void> {
    const session = this.session();
    if (!session) return;
    this.phase.set('checking');
    this.actionFailed.set(false);
    try {
      const result = await firstValueFrom(call(session.id));
      this.results.update((r) => [...r.slice(0, this.index()), result]);
      this.phase.set('checked');
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'conflict') {
        // Answered elsewhere (another tab) or out of step: take the server's state.
        await this.resync(session.id);
      } else {
        this.phase.set('answering');
        this.actionFailed.set(true);
      }
    }
  }

  private async finish(): Promise<void> {
    const session = this.session();
    if (!session) return;
    this.phase.set('finishing');
    this.actionFailed.set(false);
    try {
      this.result.set(await firstValueFrom(this.api.finish(session.id)));
      this.phase.set('finished');
    } catch {
      this.phase.set('checked');
      this.actionFailed.set(true);
    }
  }

  private async resync(sessionId: string): Promise<void> {
    try {
      this.adopt(await firstValueFrom(this.api.load(sessionId)));
    } catch (error) {
      this.fail(problemOf(error));
    }
  }

  /** Takes a session from the server, at its position (a resumed one may be half done). */
  private adopt(session: PracticeSession): void {
    this.session.set(session);
    this.results.set(session.answered);
    this.clearAnswer();
    if (session.result) {
      this.index.set(Math.max(0, session.questions.length - 1));
      this.result.set(session.result);
      this.phase.set('finished');
    } else if (session.position >= session.questions.length) {
      // Everything answered but not finished (closed on the last feedback): finish now.
      this.index.set(session.questions.length - 1);
      this.phase.set('checked');
      void this.finish();
    } else {
      this.index.set(session.position);
      this.phase.set('answering');
    }
  }

  private clearAnswer(): void {
    this.selection.set(null);
    this.built.set([]);
    this.spoken.set(null);
    this.actionFailed.set(false);
  }

  private reset(): void {
    this.phase.set('loading');
    this.problem.set(null);
    this.session.set(null);
    this.index.set(0);
    this.results.set([]);
    this.result.set(null);
    this.clearAnswer();
  }

  private fail(problem: PracticeProblem): void {
    this.problem.set(problem);
    this.phase.set('error');
  }
}

function problemOf(error: unknown): PracticeProblem {
  if (error instanceof ApiError) {
    if (error.code === 'locked') return 'locked';
    if (error.code === 'not-enrolled') return 'not-enrolled';
    if (error.code === 'placement-closed') return 'placement-closed';
    if (error.code === 'unknown-station' || error.code === 'unknown-session') {
      return 'unknown-station';
    }
  }
  return 'failed';
}
