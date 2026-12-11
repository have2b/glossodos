import { Component, inject } from '@angular/core';
import { Mascot } from '../../shared/ui/mascot/mascot';
import { Waking } from './waking';

/**
 * A calm note at the top of every page while the backend wakes up (see `Waking`): Bao naps, the
 * trains start. It leaves by itself once the answers come. The region is always there, so
 * screen readers announce the note when it appears.
 */
@Component({
  selector: 'app-waking-banner',
  imports: [Mascot],
  host: {
    class:
      'pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 flex justify-center px-4',
  },
  template: `
    <div role="status" aria-live="polite">
      @if (waking.waking()) {
        <div
          class="pointer-events-auto flex max-w-sm items-center gap-3 rounded-lg bg-card py-2 pr-4 pl-2 text-sm shadow-card motion-safe:animate-rise-in"
        >
          <app-mascot pose="sleeping" [size]="40" class="shrink-0" />
          <div class="min-w-0">
            <p class="font-semibold" i18n="@@wake.title">Waking up the trains…</p>
            <p class="text-xs text-muted" i18n="@@wake.body">
              The servers nap when nobody rides. This can take up to a minute.
            </p>
          </div>
        </div>
      }
    </div>
  `,
})
export class WakingBanner {
  protected readonly waking = inject(Waking);
}
