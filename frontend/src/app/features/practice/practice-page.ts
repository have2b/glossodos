import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideTriangleAlert } from '@lucide/angular';
import { map } from 'rxjs';
import { AudioService } from '../../core/audio/audio.service';
import { SoundService } from '../../core/audio/sound.service';
import { PageTitleStrategy } from '../../core/title/page-title.strategy';
import { ShellDataService } from '../../layout/app-shell/shell-data.service';
import { Button } from '../../shared/ui/button/button';
import { ChoiceOptions } from './components/choice-options';
import { FeedbackBanner } from './components/feedback-banner';
import { QuestionPrompt } from './components/question-prompt';
import { QuizHeader } from './components/quiz-header';
import { ResultScreen } from './components/result-screen';
import { SentenceBuilder } from './components/sentence-builder';
import { SpeechInput } from './components/speech-input';
import { PracticeStore } from './practice.store';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';

const panel = 'rounded-lg bg-card p-5 shadow-card';

/**
 * Practice: one lesson or interchange exam, a question at a time. `/practice/:stationId` starts
 * (or resumes) that station; `/practice` starts "you are here" on the learner's line, and
 * `/practice?placement=<course>` the line's placement test.
 *
 * Keys: 1–9 pick an option, Enter checks and continues, Backspace takes back the last word.
 */
@Component({
  imports: [
    Button,
    ChoiceOptions,
    FeedbackBanner,
    LucideTriangleAlert,
    QuestionPrompt,
    QuizHeader,
    ResultScreen,
    RouterLink,
    SentenceBuilder,
    Skeleton,
    SpeechInput,
  ],
  providers: [PracticeStore],
  selector: 'app-practice-page',
  host: {
    class: 'mx-auto flex max-w-170 flex-col gap-4.5',
    '(document:keydown)': 'onKey($event)',
  },
  template: `
    <h1 class="sr-only">{{ title() }}</h1>

    @switch (store.phase()) {
      @case ('loading') {
        <div class="flex flex-col gap-4.5" role="status" aria-busy="true">
          <span class="sr-only" i18n="@@practice.loading">Loading…</span>
          <div class="flex items-center gap-3" aria-hidden="true">
            <app-skeleton shape="round" class="size-10 shrink-0" />
            <app-skeleton shape="text" class="h-1 flex-1" />
          </div>
          <app-skeleton shape="text" class="h-3 w-40" />
          <app-skeleton shape="text" class="h-8 w-3/4" />
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-hidden="true">
            @for (i of [1, 2, 3, 4]; track i) {
              <app-skeleton class="h-13" />
            }
          </div>
        </div>
      }
      @case ('error') {
        <div [class]="panel" role="alert" animate.enter="animate-rise-in">
          <div class="flex items-start gap-3">
            <svg
              lucideTriangleAlert
              [size]="20"
              class="mt-0.5 shrink-0 text-accent-ink"
              aria-hidden="true"
            ></svg>
            <div class="min-w-0">
              @switch (store.problem()) {
                @case ('locked') {
                  <p class="font-semibold" i18n="@@practice.error.locked">
                    This station isn't open yet.
                  </p>
                  <p class="mt-1 text-sm text-muted" i18n="@@practice.error.lockedBody">
                    Stations open one after another. Finish the ones before it first.
                  </p>
                }
                @case ('not-enrolled') {
                  <p class="font-semibold" i18n="@@practice.error.notEnrolled">
                    You haven't started this line yet.
                  </p>
                }
                @case ('placement-closed') {
                  <p class="font-semibold" i18n="@@practice.error.placementClosed">
                    The placement test is only for the start of a line.
                  </p>
                  <p class="mt-1 text-sm text-muted" i18n="@@practice.error.placementClosedBody">
                    You've already ridden past the first station, so carry on from where you are.
                  </p>
                }
                @case ('unknown-station') {
                  <p class="font-semibold" i18n="@@practice.error.unknown">
                    There is no such station.
                  </p>
                }
                @default {
                  <p class="font-semibold" i18n="@@practice.error.failed">
                    This station couldn't be loaded.
                  </p>
                }
              }
              <div class="mt-3 flex flex-wrap gap-2">
                @if (store.problem() === 'failed') {
                  <button appButton variant="secondary" type="button" (click)="restart()">
                    <ng-container i18n="@@practice.retry">Try again</ng-container>
                  </button>
                }
                <a appButton variant="secondary" routerLink="/lines">
                  <ng-container i18n="@@practice.toLines">See your lines</ng-container>
                </a>
              </div>
            </div>
          </div>
        </div>
      }
      @default {
        @if (store.session(); as session) {
          <app-quiz-header
            [total]="store.total()"
            [index]="store.index()"
            [done]="finished()"
            [xp]="finished() ? (store.result()?.xp ?? 0) : store.xp()"
            [station]="stationName()"
            (close)="close()"
          />

          @if (finished()) {
            <app-result-screen
              [session]="session"
              [result]="store.result()!"
              [lang]="lang()"
              (again)="restart(session.station.id)"
            />
          } @else if (store.question(); as q) {
            <!-- Keyed on the question, so each one slides in. -->
            @for (key of [q.n]; track key) {
              <div class="flex flex-col gap-4.5" animate.enter="animate-slide-in">
                <app-question-prompt
                  [question]="q"
                  [station]="stationName()"
                  [lang]="lang()"
                  [answer]="store.feedback()?.correctAnswer ?? null"
                  [transcript]="store.feedback()?.transcript ?? null"
                />
                @if (q.kind === 'build') {
                  <app-sentence-builder
                    [tokens]="q.options"
                    [built]="store.built()"
                    [result]="store.feedback()"
                    [disabled]="busy()"
                    [lang]="lang()"
                    (place)="store.place($event)"
                    (unplace)="store.unplace($event)"
                  />
                } @else if (q.kind === 'speak') {
                  <app-speech-input
                    [lang]="lang()"
                    [transcript]="store.spoken()"
                    [result]="store.feedback()"
                    [disabled]="busy()"
                    (heard)="store.say($event)"
                  />
                } @else {
                  <app-choice-options
                    [attr.aria-label]="q.instruction"
                    [options]="q.options"
                    [selection]="store.selection()"
                    [result]="store.feedback()"
                    [disabled]="busy()"
                    [lang]="q.kind === 'listen' ? null : lang()"
                    (pick)="store.select($event)"
                  />
                }
              </div>
            }

            <div aria-live="polite">
              @if (store.feedback(); as feedback) {
                <app-feedback-banner
                  [result]="feedback"
                  [lang]="lang()"
                  animate.enter="animate-rise-in"
                />
              }
              @if (store.actionFailed()) {
                <p class="text-sm text-bad" role="alert" i18n="@@practice.actionFailed">
                  The server couldn't be reached. Try again.
                </p>
              }
            </div>

            <!-- Below 640px: stuck to the bottom of the screen, the main button full width. -->
            <div
              class="sticky bottom-0 -mx-4 -mb-7 flex items-center justify-between gap-2.5 border-t border-line bg-bg px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:mb-0 sm:bg-transparent sm:px-0 sm:pt-4 sm:pb-0"
            >
              <button
                appButton
                variant="secondary"
                type="button"
                class="sm:min-w-37.5"
                [class.invisible]="store.phase() !== 'answering'"
                [disabled]="store.phase() !== 'answering'"
                (click)="store.skip()"
              >
                <ng-container i18n="@@practice.skip">Skip</ng-container>
              </button>
              <button
                #primary
                appButton
                type="button"
                class="flex-1 sm:min-w-37.5 sm:flex-none"
                variant="press"
                [disabled]="!canGoOn()"
                [attr.aria-busy]="busy() ? 'true' : null"
                (click)="goOn()"
              >
                @if (store.phase() === 'checked' || store.phase() === 'finishing') {
                  <ng-container i18n="@@practice.continue">Continue</ng-container>
                } @else {
                  <ng-container i18n="@@practice.check">Check</ng-container>
                }
              </button>
            </div>
            <p class="-mt-1 text-center text-xs text-muted max-sm:hidden" aria-hidden="true">
              @if (q.kind === 'build') {
                <span class="kbd">Backspace</span>
                <ng-container i18n="@@practice.keys.unplace"> takes back a word, </ng-container>
              } @else if (q.kind !== 'speak') {
                <span class="kbd">1</span>–<span class="kbd">{{ q.options.length }}</span>
                <ng-container i18n="@@practice.keys.pick"> to pick, </ng-container>
              }
              <span class="kbd">Enter</span>
              <ng-container i18n="@@practice.keys.go"> to check and go on</ng-container>
            </p>
          }
        }
      }
    }

    <dialog
      #confirm
      class="m-auto w-[min(92vw,400px)] rounded-xl bg-popover p-5 text-ink shadow-pop backdrop:bg-backdrop open:animate-scale-in open:backdrop:animate-fade-in"
      aria-labelledby="leave-title"
    >
      <h2 id="leave-title" class="text-lg font-semibold" i18n="@@practice.leave.title">
        Stop here?
      </h2>
      <p class="mt-1 text-sm text-muted" i18n="@@practice.leave.body">
        Your answers so far won't count, and the station starts over next time.
      </p>
      <div class="mt-5 flex flex-wrap justify-end gap-2">
        <button appButton variant="secondary" type="button" (click)="confirm.close()">
          <ng-container i18n="@@practice.leave.stay">Keep going</ng-container>
        </button>
        <button appButton variant="danger-soft" type="button" (click)="leave()">
          <ng-container i18n="@@practice.leave.confirm">Leave</ng-container>
        </button>
      </div>
    </dialog>
  `,
})
export class PracticePage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly audio = inject(AudioService);
  private readonly sound = inject(SoundService);
  private readonly shell = inject(ShellDataService);
  protected readonly store = inject(PracticeStore);

  protected readonly title = inject(PageTitleStrategy).pageTitle;
  protected readonly panel = panel;

  private readonly confirm = viewChild.required<ElementRef<HTMLDialogElement>>('confirm');

  private readonly stationId = toSignal(this.route.paramMap.pipe(map((p) => p.get('stationId'))), {
    initialValue: null,
  });
  /** `/practice?placement=de-a1`: the placement test of that line (from the first-run flow). */
  private readonly placement = toSignal(
    this.route.queryParamMap.pipe(map((p) => p.get('placement'))),
    { initialValue: null },
  );

  /** A placement test's stand-in station has no name; the header says what it is instead. */
  protected readonly stationName = computed(() => {
    const session = this.store.session();
    return session?.kind === 'placement'
      ? $localize`:@@practice.placement.name:Placement test`
      : (session?.station.name ?? '');
  });

  /** The language being learned, from the course id (`de-a1` → `de`). */
  protected readonly lang = computed(
    () => this.store.session()?.station.courseId.split('-')[0] ?? 'de',
  );
  protected readonly finished = computed(() => this.store.phase() === 'finished');
  protected readonly busy = computed(
    () => this.store.phase() === 'checking' || this.store.phase() === 'finishing',
  );
  protected readonly canGoOn = computed(
    () => this.store.canCheck() || this.store.phase() === 'checked',
  );

  constructor() {
    // A new station (including "Next station" on the result screen) starts a new session.
    effect(() => {
      const id = this.stationId();
      const placement = this.placement();
      untracked(() =>
        placement && !id ? void this.store.startPlacement(placement) : void this.store.start(id),
      );
    });

    // The Practice tab with no line to practise on: pick one first.
    effect(() => {
      if (this.store.problem() === 'no-line') {
        untracked(() => void this.router.navigate(['/lines'], { replaceUrl: true }));
      }
    });

    // Streak, review badge and next-level stops move with a finished lesson. Progress and review
    // learn of it through events, so the next navigation reads the shell again as well.
    effect(() => {
      if (this.finished()) untracked(() => this.shell.refreshAfterEvents());
    });

    // A right or wrong answer chimes (when sound effects are on).
    effect(() => {
      const feedback = this.store.feedback();
      if (feedback) untracked(() => this.sound.play(feedback.correct ? 'right' : 'wrong'));
    });

    // Listening clips load with the session, so each plays at once.
    effect(() => {
      const questions = this.store.session()?.questions ?? [];
      untracked(() => this.audio.preload(questions.map((q) => q.audioUrl)));
    });

    // A listening question plays as it opens.
    effect(() => {
      const q = this.store.question();
      if (q?.kind !== 'listen' || this.store.phase() !== 'answering') return;
      const speech = { url: q.audioUrl, text: q.text, language: this.lang() };
      untracked(() => this.audio.say(speech));
    });
  }

  /** Check, or after the feedback, go on. */
  protected goOn(): void {
    if (this.store.phase() === 'checked') void this.store.continue();
    else void this.store.check();
  }

  protected restart(stationId: string | null = this.stationId()): void {
    const placement = this.placement();
    if (placement && !stationId) void this.store.startPlacement(placement);
    else void this.store.start(stationId);
  }

  /** × in the header: mid-session it asks first, since leaving drops the answers. */
  protected close(): void {
    if (this.store.started() && !this.finished()) {
      this.confirm().nativeElement.showModal();
    } else {
      void this.leave();
    }
  }

  protected async leave(): Promise<void> {
    this.confirm().nativeElement.close();
    this.audio.stop();
    const courseId = this.store.session()?.station.courseId;
    if (this.store.started() && !this.finished()) await this.store.abandon();
    void this.router.navigate(courseId ? ['/lines', courseId] : ['/lines']);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target instanceof Element ? event.target : null;
    // Typing somewhere, a dialog open, or a link or the close button in focus: leave keys alone.
    if (target?.closest('input, textarea, select, [contenteditable], dialog, a, app-quiz-header')) {
      return;
    }
    const q = this.store.question();
    const phase = this.store.phase();
    if (!q || (phase !== 'answering' && phase !== 'checked')) return;

    if (q.kind !== 'build' && q.kind !== 'speak' && /^[1-9]$/.test(event.key)) {
      const option = Number(event.key) - 1;
      if (option < q.options.length && phase === 'answering') {
        event.preventDefault();
        this.store.select(option);
      }
    } else if (event.key === 'Enter') {
      if (this.canGoOn()) {
        // Also stops Enter on a focused option or word from picking it again.
        event.preventDefault();
        this.goOn();
      }
    } else if (event.key === 'Backspace' && q.kind === 'build' && phase === 'answering') {
      const built = this.store.built();
      if (built.length) {
        event.preventDefault();
        this.store.unplace(built.length - 1);
      }
    }
  }
}
