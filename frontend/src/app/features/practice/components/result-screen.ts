import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight, LucideRotateCcw, LucideTrainFront } from '@lucide/angular';
import type { PracticeSession, SessionResult } from '../../../core/api/models';
import { Button } from '../../../shared/ui/button/button';

// Label first for <dl>, value shown on top.
const stat = 'flex flex-col-reverse rounded-lg border border-line bg-card px-1.5 py-3';
const statValue = 'block font-display text-[22px] leading-tight font-bold tabular-nums';
const statLabel = 'text-xs text-muted';

/**
 * The end of a session: a badge, what was reached, the score, the XP and the time, then "Practise
 * again" and the way on (the next station, or back to the line).
 */
@Component({
  imports: [Button, LucideArrowRight, LucideRotateCcw, LucideTrainFront, RouterLink],
  selector: 'app-result-screen',
  host: { class: 'flex flex-col items-center gap-3 py-5 text-center' },
  template: `
    @let r = result();
    @let s = session().station;
    <span
      class="grid size-19 place-items-center rounded-2xl animate-scale-in"
      [class]="failed() ? 'bg-ink text-bg' : 'bg-accent text-on-accent'"
      aria-hidden="true"
    >
      @if (failed()) {
        <svg lucideRotateCcw [size]="36"></svg>
      } @else {
        <svg lucideTrainFront [size]="38"></svg>
      }
    </span>

    <div class="stagger flex w-full flex-col items-center gap-3">
      <p class="text-[11px] font-bold tracking-[0.08em] text-muted uppercase">
        @if (session().kind === 'lesson') {
          <ng-container i18n="@@practice.result.reached">Station reached</ng-container>
        } @else if (r.passed) {
          <ng-container i18n="@@practice.result.passed">Interchange passed</ng-container>
        } @else {
          <ng-container i18n="@@practice.result.failed">Not passed yet</ng-container>
        }
      </p>
      <h2
        class="text-[34px] leading-none font-black tracking-tight hyphens-auto [overflow-wrap:anywhere]"
        [attr.lang]="lang()"
      >
        {{ s.name }}
      </h2>
      <p class="max-w-110 text-muted">
        @if (failed()) {
          <ng-container i18n="@@practice.result.passMark"
            >You need {{ passMark() }}% to pass and got {{ score() }}%. Go over the zone's stations,
            then try again.</ng-container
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
          <dd [class]="statValue">+{{ r.xp }}</dd>
        </div>
        <div [class]="stat">
          <dt [class]="statLabel" i18n="@@practice.result.time">Time</dt>
          <dd [class]="statValue">{{ time() }}</dd>
        </div>
      </dl>

      <div class="mt-2 flex flex-wrap justify-center gap-2.5">
        <button appButton variant="outline" type="button" (click)="again.emit()">
          <svg lucideRotateCcw [size]="16" aria-hidden="true"></svg>
          @if (failed()) {
            <ng-container i18n="@@practice.result.retry">Try again</ng-container>
          } @else {
            <ng-container i18n="@@practice.result.again">Practise again</ng-container>
          }
        </button>
        @if (r.nextStation; as next) {
          <a appButton variant="accent" [routerLink]="['/practice', next.id]">
            <ng-container i18n="@@practice.result.nextCta">Next station</ng-container>
            <svg lucideArrowRight [size]="18" aria-hidden="true"></svg>
          </a>
        } @else {
          <a appButton [routerLink]="['/lines', s.courseId]">
            <ng-container i18n="@@practice.result.lineCta">Back to the line</ng-container>
          </a>
        }
      </div>
    </div>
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
