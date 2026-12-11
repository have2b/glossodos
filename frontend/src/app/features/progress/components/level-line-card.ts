import { Component, input } from '@angular/core';
import type { CefrLevel, LevelLine } from '../../../core/api/models';
import { Card } from '../../../shared/ui/card/card';
import { ProgressBar } from '../../../shared/ui/progress-bar/progress-bar';
import { TransitTrack, type TransitStop } from '../../../shared/ui/transit-track/transit-track';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const STOPS: TransitStop[] = LEVELS.map((name) => ({ name }));

/** Each line on the CEFR scale (A1 … C2), and how far to its next level. */
@Component({
  imports: [Card, ProgressBar, TransitTrack],
  selector: 'app-level-line-card',
  host: { class: 'block' },
  template: `
    <app-card class="h-full" i18n-heading="@@progress.levels" heading="Level line">
      <ul class="flex flex-col gap-6">
        @for (line of levels(); track line.course.id) {
          <li>
            <div class="mb-3 flex items-baseline justify-between gap-3">
              <span class="font-semibold">{{ line.course.name }}</span>
              @if (line.nextLevel) {
                <span class="meta" i18n="@@progress.levels.toNext"
                  >{{ line.percentToNext }}% to {{ line.nextLevel }}</span
                >
              }
            </div>
            <app-transit-track
              tone="surface"
              [stops]="stops"
              [current]="index(line.level)"
              [label]="line.course.name"
            />
            <app-progress-bar
              class="mt-3"
              [value]="line.percentToNext"
              [color]="line.course.color"
              [label]="line.course.name + ' ' + line.level"
            />
          </li>
        }
      </ul>
    </app-card>
  `,
})
export class LevelLineCard {
  readonly levels = input.required<readonly LevelLine[]>();

  protected readonly stops = STOPS;

  protected index(level: CefrLevel): number {
    return Math.max(0, LEVELS.indexOf(level));
  }
}
