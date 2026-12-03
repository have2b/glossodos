import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import type { CatalogCourse, Enrollment, LineMap, StationDetail } from '../../../core/api/models';

/** A course the learner follows, with where they are on it. */
export interface EnrolledCourse extends CatalogCourse {
  currentStationId: string;
}

/**
 * Data for the Lines page: the catalog's courses, the learner's enrollments, and the route map that the
 * gateway assembles from both (`GET /api/lines/{courseId}`).
 */
@Injectable({ providedIn: 'root' })
export class LinesService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  /** Every course, for "New line". */
  courses(): Observable<CatalogCourse[]> {
    return this.http.get<CatalogCourse[]>(`${this.base}/catalog/courses`);
  }

  /** The courses the learner follows, most recently active first. */
  enrollments(): Observable<EnrolledCourse[]> {
    return forkJoin([
      this.http.get<Enrollment[]>(`${this.base}/learner/me/enrollments`),
      this.courses(),
    ]).pipe(
      map(([enrollments, courses]) =>
        enrollments.flatMap((e) => {
          const course = courses.find((c) => c.id === e.courseId);
          return course ? [{ ...course, currentStationId: e.currentStationId }] : [];
        }),
      ),
    );
  }

  /** The route map of a course with the learner's position. Fails with `not-enrolled` if they don't follow it. */
  line(courseId: string): Observable<LineMap> {
    return this.http.get<LineMap>(`${this.base}/lines/${encodeURIComponent(courseId)}`);
  }

  station(stationId: string): Observable<StationDetail> {
    return this.http.get<StationDetail>(
      `${this.base}/catalog/stations/${encodeURIComponent(stationId)}`,
    );
  }

  /** Starts a line at its first station; enrolling again is harmless. */
  enroll(courseId: string): Observable<Enrollment> {
    return this.http.post<Enrollment>(`${this.base}/learner/me/enrollments`, { courseId });
  }
}
