import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import type { HomeData } from '../../../core/api/models';
import { HOME_FIXTURE } from './home.fixtures';

/** Data for the Home page. Returns fixtures until phase 5 (`GET /api/home`). */
@Injectable({ providedIn: 'root' })
export class HomeService {
  home(): Observable<HomeData> {
    return of(HOME_FIXTURE);
  }
}
