import { Component, computed, input, output } from '@angular/core';
import { LucideX } from '@lucide/angular';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { TransitTrack, type TransitStop } from '../../../shared/ui/transit-track/transit-track';

/**
 * Close, the session as a short transit line (a stop per question, then the station itself as a
 * larger last stop), and the XP so far. The XP pops each time it changes.
 *
 * <app-quiz-header [total]="5" [index]="2" [done]="false" [xp]="8" station="Am Bahnhof" (close)="…" />
 */
@Component({
  imports: [IconButton, LucideX, TransitTrack],
  selector: 'app-quiz-header',
  host: { class: 'flex items-center gap-3' },
  template: `
    <button
      appIconButton
      type="button"
      i18n-aria-label="@@practice.close"
      aria-label="Close"
      (click)="close.emit()"
    >
      <svg lucideX [size]="18" aria-hidden="true"></svg>
    </button>
    <app-transit-track
      class="min-w-0 flex-1"
      tone="surface"
      [labels]="false"
      [stops]="stops()"
      [current]="done() ? total() : index()"
      [label]="trackLabel()"
    />
    <!-- Keyed on the value, so every change replays the pop. -->
    @for (value of [xp()]; track value) {
      <span
        class="meta min-w-12 text-right font-bold text-accent-ink"
        [class.animate-pop]="value > 0"
        >{{ done() ? '+' : '' }}{{ value }} XP</span
      >
    }
  `,
})
export class QuizHeader {
  readonly total = input.required<number>();
  /** The open question. */
  readonly index = input.required<number>();
  /** On the result screen: the whole line is done. */
  readonly done = input(false);
  readonly xp = input.required<number>();
  /** The station's name, the last stop. */
  readonly station = input.required<string>();
  readonly close = output();

  protected readonly stops = computed<TransitStop[]>(() => [
    ...Array.from({ length: this.total() }, (_, i) => ({ name: `${i + 1}` })),
    { name: this.station(), exam: true },
  ]);

  protected readonly trackLabel = computed(() =>
    this.done()
      ? $localize`:@@practice.track.done:All questions answered`
      : $localize`:@@practice.track:Question ${this.index() + 1}:n: of ${this.total()}:total:`,
  );
}
