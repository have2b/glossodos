import {
  Component,
  ElementRef,
  LOCALE_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  DAILY_GOALS,
  type CatalogCourse,
  type DailyGoalXp,
  type UiLanguage,
} from '../../core/api/models';
import { OnboardingService } from '../../core/onboarding/onboarding.service';
import { GOAL_NAMES } from '../../core/settings/goal-names';
import { Button } from '../../shared/ui/button/button';
import { Mascot } from '../../shared/ui/mascot/mascot';
import { Segmented, type SegmentedOption } from '../../shared/ui/segmented/segmented';
import { Sfx } from '../../shared/ui/sfx/sfx';
import { SpeechBubble } from '../../shared/ui/speech-bubble/speech-bubble';
import { LinesService } from '../lines/data/lines.service';
import { lineColor } from '../lines/line-color';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';

export type WelcomeStep = 'language' | 'line' | 'goal' | 'start' | 'aboard';
const STEPS: readonly WelcomeStep[] = ['language', 'line', 'goal', 'start'];

export type StartChoice = 'beginning' | 'placement';

const LANGUAGES: { value: UiLanguage; name: string }[] = [
  { value: 'vi', name: 'Tiếng Việt' },
  { value: 'en', name: 'English' },
  { value: 'de', name: 'Deutsch' },
];

// A choice card: white with the card ring, the chosen one ringed in the accent.
const choice =
  'flex w-full cursor-pointer items-center gap-3 rounded-lg bg-card p-3 text-left shadow-card transition-[background-color,box-shadow,scale] duration-150 hover:bg-card-hover active:scale-99 aria-pressed:ring-2 aria-pressed:ring-accent';

/**
 * The first-run flow after sign-up, one question per step: the learner's language, the line to
 * ride, a daily goal, and where to start (the first station, or a placement test that may skip
 * zones). Bao asks each question in a speech bubble; each step has one main button. Starting from
 * the beginning ends on the "ALL ABOARD!" comic moment; the placement test opens in Practice.
 * "Skip for now" marks the flow done without choosing anything.
 */
@Component({
  imports: [Button, Mascot, Segmented, Sfx, Skeleton, SpeechBubble],
  selector: 'app-welcome-page',
  host: {
    // The page is its own layout (no shell), so it is the main landmark.
    role: 'main',
    class: 'flex min-h-full flex-col items-center bg-bg px-4 py-6 sm:py-10 lg:justify-center',
  },
  template: `
    <h1 class="sr-only" i18n="@@welcome.title">Welcome aboard</h1>

    @if (step() === 'aboard') {
      <section
        class="flex w-full max-w-xl flex-col items-center gap-4 py-6 text-center"
        aria-labelledby="aboard-title"
        animate.enter="animate-rise-in"
      >
        <div
          class="halftone relative grid w-full place-items-center rounded-2xl bg-accent-soft pt-5 pb-2"
        >
          <app-mascot pose="cheering" [size]="150" pop />
          <app-sfx class="absolute top-5 right-6 [animation-delay:180ms]" tone="progress"
            >TOOT TOOT!</app-sfx
          >
        </div>
        <h2
          id="aboard-title"
          #heading
          tabindex="-1"
          class="display text-[44px] outline-none sm:text-6xl"
          i18n="@@welcome.aboard.title"
        >
          All aboard!
        </h2>
        <p class="max-w-sm text-muted" i18n="@@welcome.aboard.body">
          Your line is ready and the first station is waiting. A few minutes a day is all it takes.
        </p>
        <button appButton variant="press" type="button" class="mt-2" (click)="ride()">
          <ng-container i18n="@@welcome.aboard.cta">Ride to the first station</ng-container>
        </button>
      </section>
    } @else {
      <header class="flex w-full max-w-xl items-center justify-between gap-3">
        <ol class="flex items-center gap-1.5" [attr.aria-label]="progressLabel()">
          @for (s of steps; track s; let i = $index) {
            <li
              class="h-1.5 rounded-xs transition-[width,background-color] duration-200"
              [class]="
                i === index() ? 'w-6 bg-accent' : i < index() ? 'w-3 bg-accent' : 'w-3 bg-soft'
              "
              [attr.aria-current]="i === index() ? 'step' : null"
            ></li>
          }
          <li class="meta ml-1.5 text-xs text-muted" aria-hidden="true">
            {{ index() + 1 }}/{{ steps.length }}
          </li>
        </ol>
        <button appButton variant="ghost" type="button" [disabled]="busy()" (click)="skip()">
          <ng-container i18n="@@welcome.skip">Skip for now</ng-container>
        </button>
      </header>

      <section
        class="mt-6 flex w-full max-w-xl flex-col gap-5 rounded-xl bg-panel p-4 shadow-card sm:p-6"
        aria-labelledby="step-title"
      >
        @for (key of [step()]; track key) {
          <div class="flex flex-col gap-5" animate.enter="animate-slide-in">
            <div class="flex items-end gap-2">
              <app-mascot class="shrink-0" pose="conductor" [size]="88" />
              <app-speech-bubble class="mb-6" tail="left">
                <h2 id="step-title" #heading tabindex="-1" class="outline-none">
                  @switch (step()) {
                    @case ('language') {
                      <ng-container i18n="@@welcome.language.ask"
                        >Hi! I'm Bao, your conductor. Which language do you speak?</ng-container
                      >
                    }
                    @case ('line') {
                      <ng-container i18n="@@welcome.line.ask"
                        >Which line do you want to ride?</ng-container
                      >
                    }
                    @case ('goal') {
                      <ng-container i18n="@@welcome.goal.ask"
                        >How far do you want to ride each day?</ng-container
                      >
                    }
                    @default {
                      <ng-container i18n="@@welcome.start.ask">Where shall we start?</ng-container>
                    }
                  }
                </h2>
              </app-speech-bubble>
            </div>

            @switch (step()) {
              @case ('language') {
                <div
                  class="grid gap-2 sm:grid-cols-3"
                  role="group"
                  [attr.aria-label]="languageLabel"
                >
                  @for (l of languages; track l.value) {
                    <button
                      type="button"
                      [class]="choice + ' justify-center font-semibold'"
                      [attr.lang]="l.value"
                      [attr.aria-pressed]="native() === l.value"
                      (click)="native.set(l.value)"
                    >
                      {{ l.name }}
                    </button>
                  }
                </div>
                <p class="text-sm text-muted" i18n="@@welcome.language.hint">
                  Explanations and translations use it. You can change it in Profile.
                </p>
              }
              @case ('line') {
                @if (courses.isLoading()) {
                  <div class="flex flex-col gap-2" role="status" aria-busy="true">
                    <span class="sr-only" i18n="@@welcome.loading">Loading…</span>
                    @for (i of [1, 2]; track i) {
                      <app-skeleton class="h-16" />
                    }
                  </div>
                } @else if (courses.error()) {
                  <div class="flex flex-wrap items-center gap-3" role="alert">
                    <p class="text-sm text-bad" i18n="@@welcome.line.failed">
                      The lines couldn't be loaded.
                    </p>
                    <button appButton type="button" (click)="courses.reload()">
                      <ng-container i18n="@@welcome.retry">Try again</ng-container>
                    </button>
                  </div>
                } @else {
                  <div class="flex flex-col gap-2" role="group" [attr.aria-label]="lineLabel">
                    @for (c of courses.value() ?? []; track c.id) {
                      <button
                        type="button"
                        [class]="choice"
                        [attr.aria-pressed]="course() === c.id"
                        (click)="picked.set(c.id)"
                      >
                        <i
                          class="grid size-10 shrink-0 place-items-center rounded-md text-sm font-bold text-white not-italic"
                          [style.background]="color(c.color)"
                          aria-hidden="true"
                          >{{ c.tag }}</i
                        >
                        <span class="min-w-0 flex-1">
                          <b class="block" [attr.lang]="c.targetLanguage"
                            >{{ c.name }} {{ c.level }}</b
                          >
                          <small class="meta text-[13px] text-muted" i18n="@@welcome.line.size"
                            >{c.zones, plural, =1 {1 zone} other {{{ c.zones }} zones}} ·
                            {c.stations, plural,
                              =1 {1 station}
                              other {{{ c.stations }} stations}
                            }</small
                          >
                        </span>
                      </button>
                    }
                  </div>
                }
              }
              @case ('goal') {
                <app-segmented [label]="goalLabel" [options]="goals" [(value)]="goal" />
                <p class="text-sm text-muted" i18n="@@welcome.goal.hint">
                  A lesson earns about 20 XP. Keep the goal small enough to reach on a busy day.
                </p>
              }
              @default {
                <div class="flex flex-col gap-2" role="group" [attr.aria-label]="startLabel">
                  <button
                    type="button"
                    [class]="choice + ' flex-col items-start gap-0.5'"
                    [attr.aria-pressed]="start() === 'beginning'"
                    (click)="start.set('beginning')"
                  >
                    <b i18n="@@welcome.start.beginning">From the first station</b>
                    <small class="text-[13px] text-muted" i18n="@@welcome.start.beginningHint"
                      >New to the language, or happy to go over the basics.</small
                    >
                  </button>
                  <button
                    type="button"
                    [class]="choice + ' flex-col items-start gap-0.5'"
                    [attr.aria-pressed]="start() === 'placement'"
                    (click)="start.set('placement')"
                  >
                    <b i18n="@@welcome.start.placement">Take a placement test</b>
                    <small class="text-[13px] text-muted" i18n="@@welcome.start.placementHint"
                      >Three questions from every zone. Skip the zones you already know.</small
                    >
                  </button>
                </div>
              }
            }
          </div>
        }

        @if (failed()) {
          <p class="text-sm text-bad" role="alert" i18n="@@welcome.failed">
            That didn't work. Please try again.
          </p>
        }

        <div class="flex items-center justify-between gap-2.5 border-t border-line pt-4">
          <button
            appButton
            variant="secondary"
            type="button"
            [class.invisible]="index() === 0"
            [disabled]="index() === 0 || busy()"
            (click)="back()"
          >
            <ng-container i18n="@@welcome.back">Back</ng-container>
          </button>
          <button
            appButton
            variant="press"
            type="button"
            [disabled]="!canGoOn() || busy()"
            [attr.aria-busy]="busy() ? 'true' : null"
            (click)="next()"
          >
            @if (step() !== 'start') {
              <ng-container i18n="@@welcome.next">Next</ng-container>
            } @else if (start() === 'placement') {
              <ng-container i18n="@@welcome.start.placementCta">Start the test</ng-container>
            } @else {
              <ng-container i18n="@@welcome.start.beginningCta">All aboard</ng-container>
            }
          </button>
        </div>
      </section>
    }
  `,
})
export class WelcomePage {
  private readonly onboarding = inject(OnboardingService);
  private readonly lines = inject(LinesService);
  private readonly router = inject(Router);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  protected readonly steps = STEPS;
  protected readonly languages = LANGUAGES;
  protected readonly choice = choice;
  protected readonly color = lineColor;
  protected readonly goals: SegmentedOption<DailyGoalXp>[] = DAILY_GOALS.map((xp) => ({
    value: xp,
    label: GOAL_NAMES[xp],
    sub: `${xp} XP`,
  }));

  protected readonly languageLabel = $localize`:@@welcome.language.label:Your language`;
  protected readonly lineLabel = $localize`:@@welcome.line.label:Lines`;
  protected readonly goalLabel = $localize`:@@welcome.goal.label:Daily goal`;
  protected readonly startLabel = $localize`:@@welcome.start.label:Where to start`;

  readonly step = signal<WelcomeStep>('language');
  readonly native = signal<UiLanguage>(uiLanguage(inject(LOCALE_ID)));
  /** The line the learner picked; until then, the first one in a language they don't speak. */
  readonly picked = signal<string | null>(null);
  readonly goal = signal<DailyGoalXp>(30);
  readonly start = signal<StartChoice>('beginning');
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  /** Loaded right away: the list is small, and the line step then opens without a wait. */
  protected readonly courses = rxResource({ stream: () => this.lines.courses() });

  readonly course = computed(() => {
    const list = this.courses.value();
    return this.picked() ?? (list?.length ? firstFor(list, this.native()) : null);
  });

  protected readonly index = computed(() => STEPS.indexOf(this.step()));
  protected readonly progressLabel = computed(
    () => $localize`:@@welcome.progress:Step ${this.index() + 1}:step: of ${STEPS.length}:total:`,
  );
  protected readonly canGoOn = computed(() => this.step() !== 'line' || this.course() !== null);

  constructor() {
    // Each step's question takes focus, so screen readers read it out.
    effect(() => {
      this.step();
      untracked(() => queueMicrotask(() => this.heading()?.nativeElement.focus()));
    });
  }

  protected back(): void {
    const i = this.index();
    if (i > 0) this.go(STEPS[i - 1]);
  }

  protected async next(): Promise<void> {
    if (!this.canGoOn() || this.busy()) return;
    const i = this.index();
    if (i < STEPS.length - 1) {
      this.go(STEPS[i + 1]);
      return;
    }
    await this.run(async () => {
      const course = this.course()!;
      await this.onboarding.saveChoices(this.native(), this.goal());
      await this.onboarding.enroll(course);
      await this.onboarding.finish();
      if (this.start() === 'placement') {
        await this.router.navigate(['/practice'], { queryParams: { placement: course } });
      } else {
        this.step.set('aboard');
      }
    });
  }

  protected async skip(): Promise<void> {
    await this.run(async () => {
      await this.onboarding.finish();
      await this.router.navigateByUrl('/home');
    });
  }

  /** "Ride to the first station": the line's first lesson. */
  protected ride(): void {
    void this.router.navigateByUrl('/practice');
  }

  private go(step: WelcomeStep): void {
    this.failed.set(false);
    this.step.set(step);
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.failed.set(false);
    try {
      await work();
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}

function uiLanguage(locale: string): UiLanguage {
  const tag = locale.slice(0, 2);
  return tag === 'vi' || tag === 'de' ? tag : 'en';
}

/** The first course in a language other than the learner's own (an English speaker won't pick English). */
function firstFor(courses: CatalogCourse[], native: UiLanguage): string {
  return (courses.find((c) => c.targetLanguage !== native) ?? courses[0]).id;
}
