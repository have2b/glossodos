import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import type { ProgressData } from '../../../core/api/models';
import { PROGRESS_FIXTURE } from './progress.fixtures';

/** Data for the Progress page. Returns fixtures until phase 5 (`GET /api/progress`). */
@Injectable({ providedIn: 'root' })
export class ProgressService {
  progress(): Observable<ProgressData> {
    return of(PROGRESS_FIXTURE);
  }
}
