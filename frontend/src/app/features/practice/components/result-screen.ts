import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight, LucideMap, LucideRotateCcw } from '@lucide/angular';
import type { PracticeSession, SessionResult } from '../../../core/api/models';
import { Button } from '../../../shared/ui/button/button';
import { Mascot } from '../../../shared/ui/mascot/mascot';
import { Sfx } from '../../../shared/ui/sfx/sfx';

// Label first for <dl>, value shown on top.
const stat = 'flex flex-col-reverse rounded-lg bg-card px-1.5 py-3 shadow-card';
const statValue = 'block text-[22px] leading-tight font-semibold tabular-nums';
const statLabel = 'text-xs text-muted';

/**
 * The end of a session, as a comic moment: Bao cheering (or climbing, when an exam wasn't passed)
 * on a halftone background with a sound word, what was reached, the score, the XP and the time, then "Practise
 * again" and the way on (the next station, or back to the line). After a placement test it says
 * which zone the learner starts in instead, and leads to that zone's first station.
 */
@Component({
  imports: [Button, LucideArrowRight, LucideMap, LucideRotateCcw, Mascot, RouterLink, Sfx],
  selector: 'app-result-screen',
  host: { class: 'flex flex-col items-center gap-3 py-5 text-center' },
  template: `
    @let r = result();
    @let s = session().station;
    <div
      class="halftone relative grid w-full max-w-110 place-items-center rounded-2xl pt-4 pb-1"
      [class]="failed() ? 'bg-soft' : 'bg-accent-soft'"
    >
      <app-mascot [pose]="failed() ? 'climbing' : 'cheering'" [size]="132" pop />
      <app-sfx
        class="absolute top-4 right-5 [animation-delay:180ms]"
        [tone]="failed() ? 'bad' : 'progress'"
        [tilt]="failed() ? 6 : -8"
        >{{ failed() ? 'OOF!' : 'TOOT TOOT!' }}</app-sfx
      >
    </div>

    @if (r.placement; as placed) {
      <div class="stagger flex w-full flex-col items-center gap-3">
        <p class="display text-[40px] sm:text-5xl" i18n="@@practice.placed.title">
          Zone {{ placed.startZoneNumber }}
        </p>
        @if (r.nextStation; as next) {
          <h2
            class="text-2xl leading-tight font-semibold tracking-tight hyphens-auto [overflow-wrap:anywhere]"
            [attr.lang]="lang()"
          >
            {{ next.name }}
          </h2>
        }
        <p class="max-w-110 text-muted">
          @if (placed.zonesPassed > 0) {
            <ng-container i18n="@@practice.placed.skipped"
              >You know the first
              {placed.zonesPassed, plural, =1 {zone} other {{{ placed.zonesPassed }} zones}}
              already, so you start further along the line. Those stations count as
              done.</ng-container
            >
          } @else {
            <ng-container i18n="@@practice.placed.beginning"
              >The first zone is the right place to start. Every station after it builds on
              it.</ng-container
            >
          }
        </p>

        <dl class="grid w-full max-w-110 grid-cols-3 gap-2.5">
          <div [class]="stat">
            <dt [class]="statLabel" i18n="@@practice.result.correct">Correct</dt>
            <dd [class]="statValue">{{ r.correct }}/{{ r.total }}</dd>
          </div>
          <div [class]="stat">
            <dt [class]="statLabel" i18n="@@practice.placed.zones">Zones skipped</dt>
            <dd [class]="statValue + ' text-accent-ink'">{{ placed.zonesPassed }}</dd>
          </div>
          <div [class]="stat">
            <dt [class]="statLabel" i18n="@@practice.result.time">Time</dt>
            <dd [class]="statValue">{{ time() }}</dd>
          </div>
        </dl>

        <div class="mt-2 flex flex-wrap justify-center gap-2.5">
          <a appButton variant="secondary" [routerLink]="['/lines', s.courseId]">
            <svg lucideMap [size]="16" aria-hidden="true"></svg>
            <ng-container i18n="@@practice.placed.line">See the line</ng-container>
          </a>
          @if (r.nextStation; as next) {
            <a appButton variant="press" [routerLink]="['/practice', next.id]">
              <ng-container i18n="@@practice.placed.cta">Start here</ng-container>
              <svg lucideArrowRight [size]="18" aria-hidden="true"></svg>
            </a>
          }
        </div>
      </div>
    } @else {
      <div class="stagger flex w-full flex-col items-center gap-3">
        <p class="display text-[40px] sm:text-5xl">
          @if (session().kind === 'lesson') {
            <ng-container i18n="@@practice.result.reached">Station reached</ng-container>
          } @else if (r.passed) {
            <ng-container i18n="@@practice.result.passed">Interchange passed</ng-container>
          } @else {
            <ng-container i18n="@@practice.result.failed">Not passed yet</ng-container>
          }
        </p>
        <h2
          class="text-2xl leading-tight font-semibold tracking-tight hyphens-auto [overflow-wrap:anywhere]"
          [attr.lang]="lang()"
        >
          {{ s.name }}
        </h2>
        <p class="max-w-110 text-muted">
          @if (failed()) {
            <ng-container i18n="@@practice.result.passMark"
              >You need {{ passMark() }}% to pass and got {{ score() }}%. Go over the zone's
              stations, then try again.</ng-container
            >
          } @else if (r.nextStation; as next) {
            <ng-container i18n="@@practice.result.next"
              >Next stop: <span [attr.lang]="lang()">{{ next.name }}</span
              >.</ng-container
            >
          } @else {
            <ng-container i18n="@@practice.result.end"
              >You've reached the end of the line.</ng-container
            >
          }
        </p>

        <dl class="grid w-full max-w-110 grid-cols-3 gap-2.5">
          <div [class]="stat">
            <dt [class]="statLabel" i18n="@@practice.result.correct">Correct</dt>
            <dd [class]="statValue">{{ r.correct }}/{{ r.total }}</dd>
          </div>
          <div [class]="stat">
            <dt [class]="statLabel" i18n="@@practice.result.xp">XP</dt>
            <dd [class]="statValue + ' text-progress-ink'">+{{ r.xp }}</dd>
          </div>
          <div [class]="stat">
            <dt [class]="statLabel" i18n="@@practice.result.time">Time</dt>
            <dd [class]="statValue">{{ time() }}</dd>
          </div>
        </dl>

        <div class="mt-2 flex flex-wrap justify-center gap-2.5">
          <button appButton variant="secondary" type="button" (click)="again.emit()">
            <svg lucideRotateCcw [size]="16" aria-hidden="true"></svg>
            @if (failed()) {
              <ng-container i18n="@@practice.result.retry">Try again</ng-container>
            } @else {
              <ng-container i18n="@@practice.result.again">Practise again</ng-container>
            }
          </button>
          @if (r.nextStation; as next) {
            <a appButton variant="press" [routerLink]="['/practice', next.id]">
              <ng-container i18n="@@practice.result.nextCta">Next station</ng-container>
              <svg lucideArrowRight [size]="18" aria-hidden="true"></svg>
            </a>
          } @else {
            <a appButton variant="press" [routerLink]="['/lines', s.courseId]">
              <ng-container i18n="@@practice.result.lineCta">Back to the line</ng-container>
            </a>
          }
        </div>
      </div>
    }
  `,
})
export class ResultScreen {
  readonly session = input.required<PracticeSession>();
  readonly result = input.required<SessionResult>();
  readonly lang = input<string | null>(null);
  readonly again = output();

  protected readonly stat = stat;
  protected readonly statValue = statValue;
  protected readonly statLabel = statLabel;

  protected readonly failed = computed(() => this.result().passed === false);
  protected readonly passMark = computed(() =>
    Math.round((this.session().station.passMark ?? 0) * 100),
  );
  protected readonly score = computed(() => {
    const r = this.result();
    return r.total ? Math.round((r.correct / r.total) * 100) : 0;
  });
  /** m:ss */
  protected readonly time = computed(() => {
    const sec = Math.max(0, Math.round(this.result().durationSec));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  });
}
