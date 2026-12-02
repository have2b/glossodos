import { Injectable } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../../core/api/api-error';
import type { CourseRef, LineMap, StationDetail } from '../../../core/api/models';
import { ENROLLMENTS_FIXTURE, LINES_FIXTURE, STATION_WORDS_FIXTURE } from './lines.fixtures';

/**
 * Data for the Lines page. Returns fixtures until phase 2
 * (`GET /api/learner/me/enrollments`, `GET /api/lines/{courseId}`, `GET /api/catalog/stations/{id}`).
 */
@Injectable({ providedIn: 'root' })
export class LinesService {
  /** The courses the learner follows, most recently active first. */
  enrollments(): Observable<CourseRef[]> {
    return of(ENROLLMENTS_FIXTURE);
  }

  /** The route map of a course; without an id, of the most recently active one. */
  line(courseId: string = ENROLLMENTS_FIXTURE[0].id): Observable<LineMap> {
    const map = LINES_FIXTURE[courseId];
    return map ? of(map) : notFound();
  }

  station(stationId: string): Observable<StationDetail> {
    const station = Object.values(LINES_FIXTURE)
      .flatMap((map) => map.zones.flatMap((zone) => zone.stations))
      .find((s) => s.id === stationId);
    if (!station) return notFound();
    return of({
      id: station.id,
      questions: station.exam ? 20 : null,
      xp: station.exam ? 50 : 20,
      words: station.exam ? [] : (STATION_WORDS_FIXTURE[station.id] ?? []),
    });
  }
}

function notFound(): Observable<never> {
  return throwError(() => new ApiError('not-found', 404, 'Not found'));
}
