import { Injectable } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../../core/api/api-error';
import type {
  Answer,
  AnswerResult,
  PracticeSession,
  SessionResult,
} from '../../../core/api/models';
import {
  PRACTICE_QUESTIONS_FIXTURE,
  PRACTICE_RESULT_FIXTURE,
  PRACTICE_SESSION_FIXTURE,
} from './practice.fixtures';

/**
 * A practice session for the Practice page. Until phase 3 (`/api/practice/sessions/…`) it plays
 * the server's part with fixtures: questions go out without answers, and answers are checked here.
 */
@Injectable({ providedIn: 'root' })
export class PracticeService {
  /** Answered questions of the current session, by index: right or wrong. */
  private results = new Map<number, boolean>();

  /** Starts a session; without a station id, at the learner's next station. */
  start(stationId?: string): Observable<PracticeSession> {
    // The fixture only has Am Bahnhof, so every station gets that quiz.
    this.results = new Map();
    return of(PRACTICE_SESSION_FIXTURE);
  }

  answer(sessionId: string, index: number, answer: Answer): Observable<AnswerResult> {
    const item = PRACTICE_QUESTIONS_FIXTURE[index];
    if (sessionId !== PRACTICE_SESSION_FIXTURE.id || !item) {
      return throwError(() => new ApiError('not-found', 404, 'Not found'));
    }
    const { question, key } = item;

    let correct: boolean;
    let correctAnswer: string;
    if (question.type === 'choice' && 'choice' in answer && typeof key.answer === 'number') {
      correct = answer.choice === key.answer;
      correctAnswer = question.options[key.answer];
    } else if (question.type === 'build' && 'tokens' in answer && Array.isArray(key.answer)) {
      correct = answer.tokens.map((i) => question.tokens[i]).join(' ') === key.answer.join(' ');
      // "Wann fährt der Zug ab ?" → "Wann fährt der Zug ab?"
      correctAnswer = key.answer.join(' ').replace(/ ([?!.,])/g, '$1');
    } else {
      return throwError(() => new ApiError('validation', 400, 'Answer does not fit the question'));
    }

    this.results.set(index, correct);
    return of({ correct, correctAnswer, note: key.note });
  }

  /** Counts as wrong. */
  skip(sessionId: string, index: number): Observable<void> {
    this.results.set(index, false);
    return of(undefined);
  }

  finish(sessionId: string): Observable<SessionResult> {
    const correct = [...this.results.values()].filter(Boolean).length;
    return of({ correct, total: PRACTICE_QUESTIONS_FIXTURE.length, ...PRACTICE_RESULT_FIXTURE });
  }
}
