import { Component, input } from '@angular/core';
import type { ProgressData } from '../../../core/api/models';
import { Card } from '../../../shared/ui/card/card';
import { Heatmap } from '../../../shared/ui/heatmap/heatmap';

/** Every day of the last half year, darker the more XP against the goal. */
@Component({
  imports: [Card, Heatmap],
  selector: 'app-activity-card',
  host: { class: 'block' },
  template: `
    @let h = heatmap();
    <app-card class="h-full" i18n-heading="@@progress.activity" heading="Activity">
      <span card-action class="meta" i18n="@@progress.activity.days">{h.activeDays, plural,
        =1 {1 active day}
        other {{{ h.activeDays }} active days}
      }</span>
      <app-heatmap
        [levels]="h.levels"
        i18n-label="@@progress.activity.label"
        label="Daily activity over the last {{ h.weeks }} weeks"
      />
    </app-card>
  `,
})
export class ActivityCard {
  readonly heatmap = input.required<NonNullable<ProgressData['heatmap']>>();
}
