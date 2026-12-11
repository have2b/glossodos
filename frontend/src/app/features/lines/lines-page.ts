import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideTriangleAlert } from '@lucide/angular';
import { firstValueFrom, map } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { PageTitleStrategy } from '../../core/title/page-title.strategy';
import { BottomSheet } from '../../shared/ui/bottom-sheet/bottom-sheet';
import { Button } from '../../shared/ui/button/button';
import { CourseTabs } from './components/course-tabs';
import { EnrollDialog } from './components/enroll-dialog';
import { LineSummary } from './components/line-summary';
import { RouteMap } from './components/route-map';
import { StationDetail } from './components/station-detail';
import { LinesService } from './data/lines.service';
import { lineColor } from './line-color';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../shared/ui/error-state/error-state';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';

const panel = 'rounded-lg bg-card p-5 shadow-card';

/**
 * Lines: the learner's courses as transit lines. `/lines` opens the most recently active one;
 * `/lines/:courseId` shows its route map, with the selected station (`?station=`, by default
 * "you are here") in a panel beside it, or in a bottom sheet below 1024px.
 */
@Component({
  imports: [
    BottomSheet,
    Button,
    CourseTabs,
    EmptyState,
    EnrollDialog,
    ErrorState,
    LineSummary,
    LucideTriangleAlert,
    NgTemplateOutlet,
    RouteMap,
    RouterLink,
    Skeleton,
    StationDetail,
  ],
  selector: 'app-lines-page',
  template: `
    <h1 class="mb-3 text-3xl font-bold tracking-tight sm:sr-only">{{ title() }}</h1>

    @if (!courseId()) {
      @if (enrollments.error()) {
        <app-error-state
          class="max-w-xl"
          i18n-message="@@lines.enrollmentsFailed"
          message="Your lines couldn't be loaded."
          [error]="enrollments.error()"
          (retry)="enrollments.reload()"
        />
      } @else if (enrollments.hasValue() && enrollments.value().length === 0) {
        <app-empty-state
          class="max-w-xl"
          i18n-heading="@@lines.empty.title"
          heading="No lines yet"
          pose="conductor"
        >
          <ng-container i18n="@@lines.empty.body">
            Each course is a transit line: short lessons are stations, tests are interchanges. Pick
            a line to start at its first station.
          </ng-container>
          <button empty-action appButton variant="press" type="button" (click)="enroll.open()">
            <ng-container i18n="@@lines.empty.cta">Start a new line</ng-container>
          </button>
        </app-empty-state>
      } @else {
        <ng-container [ngTemplateOutlet]="loading" />
      }
    } @else {
      @if (enrollments.value()?.length) {
        <app-course-tabs
          class="mb-3.5"
          [courses]="enrollments.value() ?? []"
          [current]="courseId()"
          (add)="enroll.open()"
        />
      }

      @if (line.hasValue()) {
        @let view = line.value();
        @for (source of view.missing; track source) {
          <div
            class="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-card p-3 text-sm shadow-card"
            role="status"
          >
            <svg
              lucideTriangleAlert
              [size]="18"
              class="shrink-0 text-accent-ink"
              aria-hidden="true"
            ></svg>
            <p class="min-w-0 flex-1">
              @if (source === 'catalog') {
                <ng-container i18n="@@lines.missing.catalog"
                  >The route map couldn't be loaded right now.</ng-container
                >
              } @else {
                <ng-container i18n="@@lines.missing.learner"
                  >Your progress couldn't be loaded, so stations show without it.</ng-container
                >
              }
            </p>
            <button
              appButton
              variant="secondary"
              type="button"
              class="min-h-8 px-3 py-1"
              (click)="line.reload()"
            >
              <ng-container i18n="@@lines.retry">Try again</ng-container>
            </button>
          </div>
        }

        @if (view.summary; as summary) {
          <app-line-summary class="stagger mb-3.5" [summary]="summary" />
        }

        @if (view.zones.length) {
          <div
            class="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]"
            animate.enter="animate-rise-in"
          >
            <app-route-map
              class="min-w-0"
              [zones]="view.zones"
              [color]="color()"
              [lang]="view.course?.targetLanguage ?? null"
              [selectedId]="selected()?.station?.id ?? null"
              controls="station-detail"
              (select)="select($event)"
            />
            @if (selected(); as sel) {
              <app-bottom-sheet
                i18n-label="@@lines.detail.label"
                label="Station details"
                [(open)]="sheetOpen"
              >
                <app-station-detail
                  id="station-detail"
                  [station]="sel.station"
                  [zone]="sel.zone"
                  [previous]="sel.previous"
                  [detail]="detail()"
                  [failed]="!!details.error()"
                  [lang]="view.course?.targetLanguage ?? null"
                />
              </app-bottom-sheet>
            }
          </div>
        }
      } @else if (lineProblem() === 'failed') {
        <app-error-state
          class="max-w-xl"
          i18n-message="@@lines.failed"
          message="This line couldn't be loaded."
          [error]="line.error()"
          (retry)="line.reload()"
        />
      } @else if (lineProblem(); as problem) {
        <div class="max-w-lg" [class]="panel" role="alert">
          @switch (problem) {
            @case ('not-enrolled') {
              <p i18n="@@lines.notEnrolled">You haven't started this line yet.</p>
              <button
                appButton
                variant="press"
                type="button"
                class="mt-3"
                [disabled]="starting()"
                (click)="startLine()"
              >
                <ng-container i18n="@@lines.notEnrolled.cta"
                  >Start at the first station</ng-container
                >
              </button>
            }
            @case ('unknown-course') {
              <p i18n="@@lines.unknownCourse">There is no such line.</p>
              <a appButton variant="secondary" routerLink="/lines" class="mt-3 px-4">
                <ng-container i18n="@@lines.unknownCourse.cta">Back to your lines</ng-container>
              </a>
            }
          }
        </div>
      } @else {
        <ng-container [ngTemplateOutlet]="loading" />
      }
    }

    <ng-template #loading>
      <div class="flex flex-col gap-3.5" role="status" aria-busy="true">
        <span class="sr-only" i18n="@@lines.loading">Loading…</span>
        <app-skeleton shape="control" class="h-9 w-full max-w-80" />
        <app-skeleton class="h-24" />
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <app-skeleton shape="panel" class="h-96" />
          <app-skeleton class="hidden h-72 lg:block" />
        </div>
      </div>
    </ng-template>

    <app-enroll-dialog #enroll [enrolled]="enrolledIds()" (enrolled)="onEnrolled($event)" />
  `,
})
export class LinesPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly lines = inject(LinesService);

  protected readonly title = inject(PageTitleStrategy).pageTitle;
  protected readonly panel = panel;

  protected readonly courseId = toSignal(this.route.paramMap.pipe(map((p) => p.get('courseId'))), {
    initialValue: null,
  });
  private readonly stationParam = toSignal(
    this.route.queryParamMap.pipe(map((q) => q.get('station'))),
    { initialValue: null },
  );

  protected readonly enrollments = rxResource({ stream: () => this.lines.enrollments() });
  protected readonly enrolledIds = computed(() =>
    (this.enrollments.value() ?? []).map((c) => c.id),
  );

  protected readonly line = rxResource({
    params: () => this.courseId() ?? undefined,
    stream: ({ params }) => this.lines.line(params),
  });

  /** Why the line isn't shown: the learner doesn't follow it, it doesn't exist, or loading failed. */
  protected readonly lineProblem = computed(() => {
    const error = this.line.error();
    if (!error) return null;
    if (error instanceof ApiError && error.kind === 'not-found') {
      if (error.code === 'not-enrolled' || error.code === 'unknown-course') return error.code;
    }
    return 'failed';
  });

  protected readonly color = computed(() => {
    const course =
      this.line.value()?.course ?? this.enrollments.value()?.find((c) => c.id === this.courseId());
    return lineColor(course?.color);
  });

  /** Every station of the line in order, with its zone. */
  private readonly stations = computed(() =>
    (this.line.value()?.zones ?? []).flatMap((zone) =>
      zone.stations.map((station) => ({ station, zone })),
    ),
  );

  /** The station in `?station=`, else "you are here", else the first; and the one before it. */
  protected readonly selected = computed(() => {
    const all = this.stations();
    const wanted = this.stationParam();
    let i = wanted ? all.findIndex((s) => s.station.id === wanted) : -1;
    if (i < 0) i = all.findIndex((s) => s.station.state === 'now');
    if (i < 0) i = 0;
    const found = all[i];
    return found ? { ...found, previous: all[i - 1]?.station.name ?? null } : null;
  });

  protected readonly details = rxResource({
    params: () => this.selected()?.station.id,
    stream: ({ params }) => this.lines.station(params),
  });
  /** The loaded details, only once they belong to the selected station. */
  protected readonly detail = computed(() => {
    const detail = this.details.value();
    return detail && detail.id === this.selected()?.station.id ? detail : undefined;
  });

  protected readonly sheetOpen = signal(false);
  protected readonly starting = signal(false);

  constructor() {
    // /lines on its own opens the line the learner was on last.
    effect(() => {
      if (this.courseId()) return;
      const latest = this.enrollments.value()?.[0];
      if (latest) void this.router.navigate(['/lines', latest.id], { replaceUrl: true });
    });
  }

  protected select(stationId: string): void {
    this.sheetOpen.set(true);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { station: stationId },
      replaceUrl: true,
    });
  }

  protected onEnrolled(courseId: string): void {
    this.enrollments.reload();
    void this.router.navigate(['/lines', courseId]);
  }

  /** On a line the learner doesn't follow: enroll and show it. */
  protected async startLine(): Promise<void> {
    const courseId = this.courseId();
    if (!courseId) return;
    this.starting.set(true);
    try {
      await firstValueFrom(this.lines.enroll(courseId));
      this.enrollments.reload();
      this.line.reload();
    } catch {
      this.line.reload();
    } finally {
      this.starting.set(false);
    }
  }
}
