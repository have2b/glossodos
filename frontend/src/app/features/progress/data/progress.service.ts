import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import type { ProgressData } from '../../../core/api/models';
import { browserTimeZone } from '../../../core/time/time-zone';

export type ProgressRange = 'week' | 'month';

/** The Progress page in one call: the gateway's `GET /api/progress` aggregate. */
@Injectable({ providedIn: 'root' })
export class ProgressService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  /** `range` sets the XP chart: this week (Mon–Sun) or the last 30 days, each with the period before. */
  progress(range: ProgressRange = 'week'): Observable<ProgressData> {
    const params = new HttpParams().set('range', range).set('timezone', browserTimeZone());
    return this.http.get<ProgressData>(`${this.base}/progress`, { params });
  }
}
