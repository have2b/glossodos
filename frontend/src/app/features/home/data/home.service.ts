import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import type { HomeData } from '../../../core/api/models';
import { browserTimeZone } from '../../../core/time/time-zone';

/** The Home page in one call: the gateway's `GET /api/home` aggregate. */
@Injectable({ providedIn: 'root' })
export class HomeService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  home(): Observable<HomeData> {
    const params = new HttpParams().set('timezone', browserTimeZone());
    return this.http.get<HomeData>(`${this.base}/home`, { params });
  }
}
