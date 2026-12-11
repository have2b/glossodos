import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { apiInterceptor } from '../../core/api/api.interceptor';
import { AudioService } from '../../core/audio/audio.service';
import { provideFakeAuth } from '../../core/auth/testing';
import {
  PRACTICE_KEYS_FIXTURE,
  PRACTICE_RESULT_FIXTURE,
  PRACTICE_SESSION_FIXTURE,
  wrongResult,
} from './data/practice.fixtures';
import { ShellDataService } from '../../layout/app-shell/shell-data.service';
import { PracticePage } from './practice-page';

const id = PRACTICE_SESSION_FIXTURE.id;
const sessions = '/api/practice/sessions';

describe('PracticePage', () => {
  let backend: HttpTestingController;
  let harness: RouterTestingHarness;
  let shell: { refreshAfterEvents: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    shell = { refreshAfterEvents: vi.fn() };
    // happy-dom has no modal dialogs.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'auth', children: [] },
          { path: 'lines', children: [] },
          { path: 'lines/:courseId', children: [] },
          { path: 'practice', component: PracticePage },
          { path: 'practice/:stationId', component: PracticePage },
        ]),
        provideFakeAuth(),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        { provide: ShellDataService, useValue: shell },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => backend.verify());

  const el = () => harness.routeNativeElement as HTMLElement;
  const buttons = () => [...el().querySelectorAll('button')];
  const button = (text: string) => buttons().find((b) => b.textContent?.trim() === text);
  const options = () => [...el().querySelectorAll<HTMLButtonElement>('app-choice-options button')];

  async function settle() {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function open(session = PRACTICE_SESSION_FIXTURE) {
    await harness.navigateByUrl('/practice/de-a1-am-bahnhof');
    backend.expectOne(sessions).flush(session);
    await settle();
  }

  function key(k: string, target: EventTarget = document.body) {
    const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    harness.detectChanges();
  }

  it('asks a question with numbered options and Check disabled until one is picked', async () => {
    await open();

    expect(el().querySelector('h2')?.textContent).toContain('How do you say "the ticket"?');
    expect(el().textContent).toContain('Choose the translation · Am Bahnhof');
    expect(options().map((o) => o.textContent?.trim())).toEqual([
      '1die Fahrkarte',
      '2der Fahrplan',
      '3die Haltestelle',
      '4der Bahnsteig',
    ]);
    expect(button('Check')?.disabled).toBe(true);

    options()[0].click();
    harness.detectChanges();
    expect(options()[0].getAttribute('aria-pressed')).toBe('true');
    expect(button('Check')?.disabled).toBe(false);
  });

  it('checks with the keyboard, praises in German, then goes on', async () => {
    await open();

    key('1');
    key('Enter');
    const answer = backend.expectOne(`${sessions}/${id}/items/0/answer`);
    expect(answer.request.body).toEqual({ choice: 0 });
    answer.flush(PRACTICE_KEYS_FIXTURE[0].result);
    await settle();

    const feedback = el().querySelector('app-feedback-banner');
    expect(feedback?.textContent).toContain('Richtig!');
    expect(feedback?.querySelector('[lang="de"]')).not.toBeNull();
    expect(el().querySelector('app-quiz-header')?.textContent).toContain('4 XP');
    expect(options().every((o) => o.disabled)).toBe(true);

    key('Enter');
    await settle();
    expect(el().textContent).toContain('Fill the gap · Am Bahnhof');
    expect(button('Check')?.disabled).toBe(true);
  });

  it('shows the right answer in the gap when the pick was wrong', async () => {
    await open({ ...PRACTICE_SESSION_FIXTURE, position: 1, answered: [wrongResult(0)] });

    key('3');
    key('Enter');
    backend.expectOne(`${sessions}/${id}/items/1/answer`).flush(wrongResult(1));
    await settle();

    expect(el().querySelector('h2')?.textContent).toContain('möchte');
    expect(el().querySelector('app-feedback-banner')?.textContent).toContain('Not quite.');
    expect(el().querySelector('app-feedback-banner')?.textContent).toContain('Answer: möchte.');
    expect(options()[0].className).toContain('bg-good-soft');
    expect(options()[2].className).toContain('bg-bad-soft');
  });

  it('skips, which reveals the answer and hides Skip', async () => {
    await open();

    button('Skip')!.click();
    backend.expectOne(`${sessions}/${id}/items/0/skip`).flush({ ...wrongResult(0), skipped: true });
    await settle();

    expect(el().querySelector('app-feedback-banner')?.textContent).toContain('Skipped.');
    expect(buttons().find((b) => b.textContent?.trim() === 'Skip')?.disabled).toBe(true);
  });

  it('builds a sentence by tapping words, and Backspace takes the last one back', async () => {
    await open({ ...PRACTICE_SESSION_FIXTURE, position: 2, answered: answered(2) });
    const bank = () => [...el().querySelectorAll('[aria-label="Words"] button')];
    const line = () => [...el().querySelectorAll('[aria-label="Your answer"] button')];

    for (const i of [2, 0, 1]) (bank()[i] as HTMLButtonElement).click();
    harness.detectChanges();
    expect(line().map((b) => b.textContent?.trim())).toEqual(['Wann', 'fährt', 'der']);
    // A used word keeps its place in the bank, invisible.
    expect(bank()[2].className).toContain('invisible');

    key('Backspace');
    expect(line().map((b) => b.textContent?.trim())).toEqual(['Wann', 'fährt']);

    (line()[0] as HTMLButtonElement).click();
    harness.detectChanges();
    expect(line().map((b) => b.textContent?.trim())).toEqual(['fährt']);
  });

  it('plays a listening clip and shows its sentence only once answered', async () => {
    const audio = TestBed.inject(AudioService);
    const say = vi.spyOn(audio, 'say').mockImplementation(() => {});
    await open({ ...PRACTICE_SESSION_FIXTURE, position: 4, answered: answered(4) });
    const sentence = () => el().querySelector('h2 [lang="de"]');

    // The question opens playing its clip; the sentence isn't in the page yet.
    expect(say).toHaveBeenCalledWith({
      url: 'https://audio.example/7c2e9a41d0b35f68e1a4c9b2.mp3',
      text: null,
      language: 'de',
    });
    expect(sentence()).toBeNull();
    expect(el().querySelector('h2')!.textContent).toContain('What did you hear?');
    expect(el().querySelector('[aria-label="Play the sentence"]')).not.toBeNull();
    // Meanings are in the UI language.
    expect(options()[0].querySelector('[lang]')).toBeNull();

    key('1');
    key('Enter');
    backend.expectOne(`${sessions}/${id}/items/4/answer`).flush(PRACTICE_KEYS_FIXTURE[4].result);
    await settle();
    expect(sentence()!.textContent).toContain('Der Zug hat zehn Minuten Verspätung.');
    expect(sentence()!.className).not.toContain('blur-[5px]');
  });

  it('finishes after the last answer and shows the result with the next station', async () => {
    await open({ ...PRACTICE_SESSION_FIXTURE, position: 4, answered: answered(4) });

    key('1');
    key('Enter');
    backend.expectOne(`${sessions}/${id}/items/4/answer`).flush(PRACTICE_KEYS_FIXTURE[4].result);
    await settle();
    expect(shell.refreshAfterEvents).not.toHaveBeenCalled();
    key('Enter');
    backend.expectOne(`${sessions}/${id}/finish`).flush(PRACTICE_RESULT_FIXTURE);
    await settle();
    // The shell's streak and badges follow the lesson.
    expect(shell.refreshAfterEvents).toHaveBeenCalledOnce();

    const result = el().querySelector('app-result-screen')!;
    expect(result.textContent).toContain('Station reached');
    expect(result.textContent).toContain('Next stop: Einkaufen.');
    expect(result.textContent).toContain('4/5');
    expect(result.textContent).toContain('+20');
    expect(result.textContent).toContain('4:12');
    expect(result.querySelector('a')?.getAttribute('href')).toBe('/practice/de-a1-einkaufen');
    expect(el().querySelector('app-quiz-header')?.textContent).toContain('+20 XP');
  });

  it('says why a failed exam did not pass', async () => {
    await open({
      ...PRACTICE_SESSION_FIXTURE,
      kind: 'exam',
      station: { ...PRACTICE_SESSION_FIXTURE.station, passMark: 0.8 },
      position: 5,
      answered: answered(5),
      result: { ...PRACTICE_RESULT_FIXTURE, correct: 3, passed: false, xp: 0, nextStation: null },
    });

    const result = el().querySelector('app-result-screen')!;
    expect(result.textContent).toContain('Not passed yet');
    expect(result.textContent).toContain('You need 80% to pass and got 60%.');
    expect(result.querySelector('a')?.getAttribute('href')).toBe('/lines/de-a1');
  });

  it('asks before leaving mid-session, then abandons', async () => {
    await open({ ...PRACTICE_SESSION_FIXTURE, position: 1, answered: answered(1) });

    (el().querySelector('[aria-label="Close"]') as HTMLButtonElement).click();
    harness.detectChanges();
    expect(el().querySelector('dialog')?.open).toBe(true);

    button('Leave')!.click();
    backend.expectOne(`${sessions}/${id}/abandon`).flush(null);
    await settle();
    expect(TestBed.inject(Router).url).toBe('/lines/de-a1');
  });

  it('explains a locked station', async () => {
    await harness.navigateByUrl('/practice/de-a1-zahlen');
    backend
      .expectOne(sessions)
      .flush({ status: 403, code: 'locked' }, { status: 403, statusText: 'Forbidden' });
    await settle();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      "This station isn't open yet.",
    );
  });

  it('starts "you are here" from the Practice tab', async () => {
    await harness.navigateByUrl('/practice');
    backend.expectOne('/api/learner/me/enrollments').flush([
      {
        courseId: 'de-a1',
        currentStationId: 'de-a1-am-bahnhof',
        status: 'active',
        enrolledAt: '',
        lastActiveAt: '',
      },
    ]);
    await harness.fixture.whenStable();
    const start = backend.expectOne(sessions);
    expect(start.request.body).toEqual({ stationId: 'de-a1-am-bahnhof', speechRecognition: false });
    start.flush(PRACTICE_SESSION_FIXTURE);
    await settle();

    expect(el().querySelector('app-quiz-header')).not.toBeNull();
  });
});

function answered(count: number) {
  return PRACTICE_KEYS_FIXTURE.slice(0, count).map((k) => k.result);
}
