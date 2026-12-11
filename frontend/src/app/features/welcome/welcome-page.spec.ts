import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { CatalogCourse } from '../../core/api/models';
import { OnboardingService } from '../../core/onboarding/onboarding.service';
import { LinesService } from '../lines/data/lines.service';
import { WelcomePage } from './welcome-page';

const COURSES: CatalogCourse[] = [
  {
    id: 'en-b1',
    name: 'English',
    level: 'B1',
    color: 'orange',
    tag: 'B1',
    nextLevel: 'B2',
    targetLanguage: 'en',
    zones: 4,
    stations: 20,
  } as CatalogCourse,
  {
    id: 'de-a1',
    name: 'Deutsch',
    level: 'A1',
    color: 'blue',
    tag: 'A1',
    nextLevel: 'A2',
    targetLanguage: 'de',
    zones: 5,
    stations: 24,
  } as CatalogCourse,
];

describe('WelcomePage', () => {
  let calls: string[];

  async function render() {
    calls = [];
    const onboarding: Partial<OnboardingService> = {
      saveChoices: async (lang, goal) => void calls.push(`save ${lang} ${goal}`),
      enroll: async (course) => void calls.push(`enroll ${course}`),
      finish: async () => void calls.push('finish'),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OnboardingService, useValue: onboarding },
        { provide: LinesService, useValue: { courses: () => of(COURSES) } },
      ],
    });
    const fixture = TestBed.createComponent(WelcomePage);
    await fixture.whenStable();
    const router = TestBed.inject(Router);
    const navigated: unknown[] = [];
    vi.spyOn(router, 'navigate').mockImplementation(async (commands, extras) => {
      navigated.push([commands, extras?.queryParams]);
      return true;
    });
    vi.spyOn(router, 'navigateByUrl').mockImplementation(async (url) => {
      navigated.push(String(url));
      return true;
    });
    return {
      fixture,
      page: fixture.componentInstance,
      el: fixture.nativeElement as HTMLElement,
      navigated,
    };
  }

  const press = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button[variant=press]')!;
  const choose = (el: HTMLElement, text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')]
      .find((b) => b.textContent!.includes(text))!
      .click();

  async function next(
    fixture: { whenStable(): Promise<unknown>; detectChanges(): void },
    el: HTMLElement,
  ) {
    press(el).click();
    // Saving runs a few awaits deep: let them settle, then render.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('asks language, line, goal and start, then boards at the first station', async () => {
    const { fixture, page, el, navigated } = await render();
    expect(el.textContent).toContain('Which language do you speak?');

    choose(el, 'Tiếng Việt');
    await next(fixture, el);
    // A Vietnamese speaker gets the first line that isn't Vietnamese: English here.
    expect(page.course()).toBe('en-b1');
    choose(el, 'Deutsch A1');
    await next(fixture, el);
    choose(el, 'Serious');
    await next(fixture, el);
    expect(el.textContent).toContain('Where shall we start?');
    await next(fixture, el);

    expect(calls).toEqual(['save vi 50', 'enroll de-a1', 'finish']);
    expect(el.textContent).toContain('All aboard!');
    el.querySelector<HTMLButtonElement>('button[variant=press]')!.click();
    expect(navigated).toEqual(['/practice']);
  });

  it('opens the placement test of the chosen line', async () => {
    const { fixture, page, el, navigated } = await render();
    page.step.set('start');
    fixture.detectChanges();
    choose(el, 'Take a placement test');
    fixture.detectChanges();
    expect(press(el).textContent).toContain('Start the test');

    await next(fixture, el);

    expect(calls.at(-1)).toBe('finish');
    expect(navigated).toEqual([[['/practice'], { placement: page.course() }]]);
  });

  it('can be skipped, and goes back a step', async () => {
    const { fixture, el, navigated } = await render();
    await next(fixture, el);
    expect(el.textContent).toContain('Which line');
    [...el.querySelectorAll('button')].find((b) => b.textContent!.includes('Back'))!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Which language');

    [...el.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Skip for now'))!
      .click();
    await fixture.whenStable();

    expect(calls).toEqual(['finish']);
    expect(navigated).toEqual(['/home']);
  });
});
