import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/api/api-error';
import { apiInterceptor } from '../../../core/api/api.interceptor';
import { provideFakeAuth } from '../../../core/auth/testing';
import {
  PRACTICE_KEYS_FIXTURE,
  PRACTICE_RESULT_FIXTURE,
  PRACTICE_SESSION_FIXTURE,
} from './practice.fixtures';
import { PracticeService } from './practice.service';

describe('PracticeService', () => {
  let service: PracticeService;
  let backend: HttpTestingController;
  const id = PRACTICE_SESSION_FIXTURE.id;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideFakeAuth(),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(PracticeService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('starts a station with the CSRF header', async () => {
    const session = firstValueFrom(service.start('de-a1-am-bahnhof'));
    const req = backend.expectOne('/api/practice/sessions');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ stationId: 'de-a1-am-bahnhof', speechRecognition: false });
    expect(req.request.headers.get('X-Glossodos-CSRF')).toBe('1');
    req.flush(PRACTICE_SESSION_FIXTURE);

    expect((await session).questions.length).toBe(5);
  });

  it('says when the browser can recognize speech, so speaking drills are asked', () => {
    vi.stubGlobal('webkitSpeechRecognition', class {});
    service.start('de-a1-am-bahnhof').subscribe();
    vi.unstubAllGlobals();
    const req = backend.expectOne('/api/practice/sessions');
    expect(req.request.body).toEqual({ stationId: 'de-a1-am-bahnhof', speechRecognition: true });
    req.flush(PRACTICE_SESSION_FIXTURE);
  });

  it('answers, skips, finishes and abandons by question number', async () => {
    const answer = firstValueFrom(service.answer(id, 2, { tokens: [2, 0, 1, 4, 3, 5] }));
    const answerReq = backend.expectOne(`/api/practice/sessions/${id}/items/2/answer`);
    expect(answerReq.request.body).toEqual({ tokens: [2, 0, 1, 4, 3, 5] });
    answerReq.flush(PRACTICE_KEYS_FIXTURE[2].result);
    expect((await answer).correctAnswer).toBe('Wann fährt der Zug ab?');

    const skip = firstValueFrom(service.skip(id, 3));
    backend.expectOne(`/api/practice/sessions/${id}/items/3/skip`).flush({
      ...PRACTICE_KEYS_FIXTURE[3].result,
      correct: false,
      skipped: true,
    });
    expect((await skip).skipped).toBe(true);

    const finish = firstValueFrom(service.finish(id));
    const finishReq = backend.expectOne(`/api/practice/sessions/${id}/finish`);
    expect(finishReq.request.body).toEqual({ utcOffsetMinutes: -new Date().getTimezoneOffset() });
    finishReq.flush(PRACTICE_RESULT_FIXTURE);
    expect((await finish).nextStation?.name).toBe('Einkaufen');

    const abandon = firstValueFrom(service.abandon(id));
    backend
      .expectOne(`/api/practice/sessions/${id}/abandon`)
      .flush(null, { status: 204, statusText: 'No Content' });
    await abandon;
  });

  it('turns a locked station into an ApiError with its code', async () => {
    const session = firstValueFrom(service.start('de-a1-zahlen'));
    backend
      .expectOne('/api/practice/sessions')
      .flush(
        { status: 403, title: 'Forbidden', code: 'locked' },
        { status: 403, statusText: 'Forbidden' },
      );

    const error = await session.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('locked');
  });

  it('finds "you are here" on the most recently active line', async () => {
    const next = firstValueFrom(service.nextStation());
    backend.expectOne('/api/learner/me/enrollments').flush([
      {
        courseId: 'en-b1',
        currentStationId: 'en-b1-x',
        status: 'completed',
        enrolledAt: '',
        lastActiveAt: '',
      },
      {
        courseId: 'de-a1',
        currentStationId: 'de-a1-zahlen',
        status: 'active',
        enrolledAt: '',
        lastActiveAt: '',
      },
    ]);
    expect(await next).toBe('de-a1-zahlen');
  });
});
