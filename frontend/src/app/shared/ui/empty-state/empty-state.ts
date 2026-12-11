import { Component, input } from '@angular/core';
import { Card } from '../card/card';
import { Mascot, type MascotPose } from '../mascot/mascot';

/**
 * Nothing here yet: Bao, a title, a line on what would be here and how to get it, and the action
 * that does (one `press` button at most). A calm card, not a comic moment.
 *
 * <app-empty-state heading="No lines yet" pose="conductor">
 *   Each course is a transit line…
 *   <button empty-action appButton variant="press">Start a new line</button>
 * </app-empty-state>
 */
@Component({
  selector: 'app-empty-state',
  imports: [Card, Mascot],
  host: { class: 'block' },
  template: `
    <app-card>
      <div class="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
        <app-mascot [pose]="pose()" [size]="88" class="shrink-0" />
        <div class="min-w-0">
          <h2 class="text-lg font-semibold">{{ heading() }}</h2>
          <p class="mt-1 text-sm text-muted"><ng-content /></p>
          <div class="mt-4 flex flex-wrap gap-2 empty:hidden">
            <ng-content select="[empty-action]" />
          </div>
        </div>
      </div>
    </app-card>
  `,
})
export class EmptyState {
  readonly heading = input.required<string>();
  readonly pose = input<MascotPose>('lost');
}
