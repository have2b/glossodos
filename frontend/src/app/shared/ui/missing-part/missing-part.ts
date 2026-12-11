import { Component } from '@angular/core';
import { Card } from '../card/card';
import { Mascot } from '../mascot/mascot';

/**
 * Stands in for a card whose service didn't answer (an aggregate's `missing`): Bao is lost, the
 * rest of the page still works.
 *
 * <app-missing-part />
 */
@Component({
  imports: [Card, Mascot],
  selector: 'app-missing-part',
  host: { class: 'block' },
  template: `
    <app-card class="h-full">
      <div class="flex items-center gap-3 text-sm text-muted" role="status">
        <app-mascot pose="lost" [size]="44" class="shrink-0" />
        <p i18n="@@ui.missingPart">This part couldn't be loaded just now. It will be back soon.</p>
      </div>
    </app-card>
  `,
})
export class MissingPart {}
