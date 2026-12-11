import { Component, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LucideTriangleAlert } from '@lucide/angular';
import type { ProgressData } from '../../core/api/models';
import { PageTitleStrategy } from '../../core/title/page-title.strategy';
import { Button } from '../../shared/ui/button/button';
import { Card } from '../../shared/ui/card/card';
import { MissingPart } from '../../shared/ui/missing-part/missing-part';
import { ActivityCard } from './components/activity-card';
import { LevelLineCard } from './components/level-line-card';
import { SkillsCard } from './components/skills-card';
import { StatTiles } from './components/stat-tiles';
import { XpChartCard } from './components/xp-chart-card';
import { ProgressService, type ProgressRange } from './data/progress.service';

/**
 * Progress: four numbers, XP over a week or a month, the level line, the activity heatmap and the
 * skills of the active line. One call (`GET /api/progress`); a card whose service didn't answer
 * says so and the rest still shows. Switching Week / Month keeps the page and redraws the chart.
 */
@Component({
  imports: [
    ActivityCard,
    Button,
    Card,
    LevelLineCard,
    LucideTriangleAlert,
    MissingPart,
    SkillsCard,
    StatTiles,
    XpChartCard,
  ],
  selector: 'app-progress-page',
  host: { class: 'mx-auto block max-w-280' },
  template: `
    <h1 class="sr-only">{{ title() }}</h1>

    @if (data(); as p) {
      <div class="flex flex-col gap-4 lg:gap-6" [attr.aria-busy]="progress.isLoading()">
        <app-stat-tiles [tiles]="p.tiles" />

        <div class="grid gap-4 lg:grid-cols-12 lg:gap-6">
          <div class="lg:col-span-7">
            @if (p.xp; as xp) {
              <app-xp-chart-card class="h-full" [xp]="xp" [(range)]="range" />
            } @else {
              <app-missing-part class="h-full" />
            }
          </div>

          <div class="lg:col-span-5">
            @if (p.levels; as levels) {
              @if (levels.length) {
                <app-level-line-card class="h-full" [levels]="levels" />
              }
            } @else {
              <app-missing-part class="h-full" />
            }
          </div>

          <div class="lg:col-span-7">
            @if (p.heatmap; as heatmap) {
              <app-activity-card class="h-full" [heatmap]="heatmap" />
            } @else {
              <app-missing-part class="h-full" />
            }
          </div>

          <div class="lg:col-span-5">
            @if (p.skills; as skills) {
              <app-skills-card class="h-full" [skills]="skills" [insight]="p.insight" />
            } @else if (p.missing.includes('progress')) {
              <app-missing-part class="h-full" />
            }
          </div>
        </div>
      </div>
    } @else if (progress.error()) {
      <app-card role="alert">
        <div class="flex items-start gap-3">
          <svg
            lucideTriangleAlert
            [size]="20"
            class="mt-0.5 shrink-0 text-accent-ink"
            aria-hidden="true"
          ></svg>
          <div>
            <p class="font-semibold" i18n="@@progress.error">Your progress couldn't be loaded.</p>
            <button appButton type="button" class="mt-3" (click)="progress.reload()">
              <ng-container i18n="@@progress.retry">Try again</ng-container>
            </button>
          </div>
        </div>
      </app-card>
    } @else {
      <div class="flex flex-col gap-4 lg:gap-6" role="status" aria-busy="true">
        <span class="sr-only" i18n="@@progress.loading">Loading your progress…</span>
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6" aria-hidden="true">
          @for (i of [1, 2, 3, 4]; track i) {
            <span class="h-24 animate-pulse rounded-lg bg-soft"></span>
          }
        </div>
        <div class="grid gap-4 lg:grid-cols-12 lg:gap-6" aria-hidden="true">
          <span class="h-64 animate-pulse rounded-lg bg-soft lg:col-span-7"></span>
          <span class="h-64 animate-pulse rounded-lg bg-soft lg:col-span-5"></span>
        </div>
      </div>
    }
  `,
})
export class ProgressPage {
  private readonly service = inject(ProgressService);
  protected readonly title = inject(PageTitleStrategy).pageTitle;

  protected readonly range = signal<ProgressRange>('week');

  protected readonly progress = rxResource({
    params: () => this.range(),
    stream: ({ params }) => this.service.progress(params),
  });

  /** The last answer, kept while another range loads so the page doesn't blink. */
  protected readonly data = linkedSignal<ProgressData | undefined, ProgressData | undefined>({
    source: () => (this.progress.hasValue() ? this.progress.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
}
