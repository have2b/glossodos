import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { LucideTriangleAlert } from '@lucide/angular';
import { PageTitleStrategy } from '../../core/title/page-title.strategy';
import { ShellDataService } from '../../layout/app-shell/shell-data.service';
import { Button } from '../../shared/ui/button/button';
import { Card } from '../../shared/ui/card/card';
import { MissingPart } from '../../shared/ui/missing-part/missing-part';
import { EnrollDialog } from '../lines/components/enroll-dialog';
import { DailyGoalCard } from './components/daily-goal-card';
import { GreetingHeader } from './components/greeting';
import { NextStationHero } from './components/next-station-hero';
import { ReviewTile } from './components/review-tile';
import { WeekChartCard } from './components/week-chart-card';
import { WordOfDayCard } from './components/word-of-day-card';
import { YourLinesCard } from './components/your-lines-card';
import { languageOf } from './course-language';
import { HomeService } from './data/home.service';

/**
 * Home: the greeting, "you are here" on the active line, today's goal and reviews, the word of the
 * day, the learner's lines and this week's XP. One call (`GET /api/home`); a card whose service
 * didn't answer says so and the rest still shows.
 *
 * Grid: 12 columns on desktop, 2 on tablets, 1 on phones.
 */
@Component({
  imports: [
    Button,
    Card,
    DailyGoalCard,
    EnrollDialog,
    GreetingHeader,
    LucideTriangleAlert,
    MissingPart,
    NextStationHero,
    ReviewTile,
    WeekChartCard,
    WordOfDayCard,
    YourLinesCard,
  ],
  selector: 'app-home-page',
  host: { class: 'mx-auto block max-w-280' },
  template: `
    <h1 class="sr-only">{{ title() }}</h1>

    @if (home.hasValue()) {
      @let h = home.value();
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-12 lg:gap-6">
        <app-greeting
          class="sm:col-span-2 lg:col-span-12"
          [greeting]="h.greeting"
          [lang]="lang()"
        />

        <div class="sm:col-span-2 lg:col-span-8">
          @if (h.nextStation; as next) {
            <app-next-station-hero class="h-full" [next]="next" />
          } @else if (h.lines && h.lines.enrolled.length === 0) {
            <div
              class="flex h-full flex-col items-start gap-3 rounded-2xl bg-rail p-5 text-rail-ink shadow-card sm:p-6"
            >
              <p class="label" i18n="@@home.first.label">Your first line</p>
              <h2 class="text-[26px] leading-tight font-semibold" i18n="@@home.first.title">
                Pick a line and take the first train
              </h2>
              <p class="text-rail-muted" i18n="@@home.first.body">
                Each line is a course: stations are short lessons, interchanges are exams.
              </p>
              <button appButton variant="press" type="button" class="mt-2" (click)="enroll.open()">
                <ng-container i18n="@@home.first.start">Choose a line</ng-container>
              </button>
            </div>
          } @else {
            <app-missing-part class="h-full" />
          }
        </div>

        <div class="lg:col-span-4">
          @if (h.goal; as goal) {
            <app-daily-goal-card class="h-full" [goal]="goal" [today]="h.greeting.date" />
          } @else {
            <app-missing-part class="h-full" />
          }
        </div>

        <div class="lg:col-span-4">
          @if (h.review; as review) {
            <app-review-tile class="h-full" [review]="review" />
          } @else {
            <app-missing-part class="h-full" />
          }
        </div>

        <div class="lg:col-span-8 lg:row-span-2">
          @if (h.wordOfDay; as word) {
            <app-word-of-day-card class="h-full" [word]="word" />
          } @else {
            <app-missing-part class="h-full" />
          }
        </div>

        <div class="lg:col-span-4">
          @if (h.week; as week) {
            <app-week-chart-card
              class="h-full"
              [week]="week"
              [goal]="h.goal?.target ?? null"
              [date]="h.greeting.date"
            />
          } @else {
            <app-missing-part class="h-full" />
          }
        </div>

        @if (h.lines; as lines) {
          @if (lines.enrolled.length) {
            <app-your-lines-card
              class="sm:col-span-2 lg:col-span-12"
              [lines]="lines"
              (add)="enroll.open()"
            />
          }
        } @else {
          <div class="sm:col-span-2 lg:col-span-12">
            <app-missing-part class="h-full" />
          </div>
        }
      </div>
    } @else if (home.error()) {
      <app-card role="alert">
        <div class="flex items-start gap-3">
          <svg
            lucideTriangleAlert
            [size]="20"
            class="mt-0.5 shrink-0 text-accent-ink"
            aria-hidden="true"
          ></svg>
          <div>
            <p class="font-semibold" i18n="@@home.error">Home couldn't be loaded.</p>
            <button appButton type="button" class="mt-3" (click)="home.reload()">
              <ng-container i18n="@@home.retry">Try again</ng-container>
            </button>
          </div>
        </div>
      </app-card>
    } @else {
      <div
        class="grid gap-4 sm:grid-cols-2 lg:grid-cols-12 lg:gap-6"
        role="status"
        aria-busy="true"
      >
        <span class="sr-only" i18n="@@home.loading">Loading your day…</span>
        <span class="h-18 rounded-lg sm:col-span-2 lg:col-span-12" aria-hidden="true"></span>
        <span
          class="h-60 animate-pulse rounded-2xl bg-soft sm:col-span-2 lg:col-span-8"
          aria-hidden="true"
        ></span>
        <span class="h-60 animate-pulse rounded-lg bg-soft lg:col-span-4" aria-hidden="true"></span>
        <span class="h-40 animate-pulse rounded-lg bg-soft lg:col-span-4" aria-hidden="true"></span>
        <span class="h-40 animate-pulse rounded-lg bg-soft lg:col-span-8" aria-hidden="true"></span>
      </div>
    }

    <app-enroll-dialog #enroll [enrolled]="enrolledIds()" (enrolled)="onEnrolled($event)" />
  `,
})
export class HomePage {
  private readonly service = inject(HomeService);
  private readonly router = inject(Router);
  private readonly shell = inject(ShellDataService);
  protected readonly title = inject(PageTitleStrategy).pageTitle;

  protected readonly home = rxResource({ stream: () => this.service.home() });

  /** The active course's language, for the salutation's `lang`. */
  protected readonly lang = computed(() => {
    const h = this.home.hasValue() ? this.home.value() : undefined;
    const id = h?.nextStation?.course.id ?? h?.lines?.enrolled[0]?.course.id;
    return id ? languageOf(id) : 'en';
  });

  protected readonly enrolledIds = computed(() =>
    this.home.hasValue() ? (this.home.value().lines?.enrolled.map((e) => e.course.id) ?? []) : [],
  );

  protected onEnrolled(courseId: string): void {
    this.shell.refresh();
    void this.router.navigate(['/lines', courseId]);
  }
}
