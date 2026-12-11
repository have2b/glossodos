import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import type {
  Answer,
  AnswerResult,
  Enrollment,
  PracticeSession,
  SessionResult,
} from '../../../core/api/models';
import { canRecognizeSpeech } from '../../../core/speech/speech-recognition';

/**
 * Practice sessions (`/api/practice/sessions/…`). The server grades: questions come without answers,
 * and each answer comes back with whether it was right and what the right answer is.
 */
@Injectable({ providedIn: 'root' })
export class PracticeService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  /** Starts a station, or resumes the learner's running session there. */
  start(stationId: string): Observable<PracticeSession> {
    const speechRecognition = canRecognizeSpeech();
    return this.http.post<PracticeSession>(`${this.base}/practice/sessions`, {
      stationId,
      speechRecognition,
    });
  }

  /** Starts a placement test for a line the learner has just joined, or resumes it. */
  placement(courseId: string): Observable<PracticeSession> {
    const speechRecognition = canRecognizeSpeech();
    return this.http.post<PracticeSession>(`${this.base}/practice/placements`, {
      courseId,
      speechRecognition,
    });
  }

  /** The session as it is now: after a reload, or to re-sync after a conflict. */
  load(sessionId: string): Observable<PracticeSession> {
    return this.http.get<PracticeSession>(`${this.base}/practice/sessions/${sessionId}`);
  }

  answer(sessionId: string, n: number, answer: Answer): Observable<AnswerResult> {
    return this.http.post<AnswerResult>(
      `${this.base}/practice/sessions/${sessionId}/items/${n}/answer`,
      answer,
    );
  }

  /** Counts as wrong; the result shows the right answer. */
  skip(sessionId: string, n: number): Observable<AnswerResult> {
    return this.http.post<AnswerResult>(
      `${this.base}/practice/sessions/${sessionId}/items/${n}/skip`,
      {},
    );
  }

  /** Ends a session whose questions are all answered. The offset lets streaks count local days. */
  finish(sessionId: string): Observable<SessionResult> {
    return this.http.post<SessionResult>(`${this.base}/practice/sessions/${sessionId}/finish`, {
      utcOffsetMinutes: -new Date().getTimezoneOffset(),
    });
  }

  /** The close button: leaves the session unfinished. */
  abandon(sessionId: string): Observable<void> {
    return this.http.post<void>(`${this.base}/practice/sessions/${sessionId}/abandon`, {});
  }

  /** Where "Practice" without a station goes: "you are here" on the most recently active line. */
  nextStation(): Observable<string | null> {
    return this.http
      .get<Enrollment[]>(`${this.base}/learner/me/enrollments`)
      .pipe(map((list) => list.find((e) => e.status === 'active')?.currentStationId ?? null));
  }
}
