import { Component, booleanAttribute, computed, input } from '@angular/core';

export interface TransitStop {
  name: string;
  /** An interchange (exam): drawn larger, with a double ring on the rail or as a rounded square on light. */
  exam?: boolean;
  /**
   * When the name is shown under the track. `wide` hides it below 640px, for in-between stops
   * on a crowded track. Screen readers always get every name.
   */
  label?: 'always' | 'wide' | 'hidden';
}

export type TransitStopState = 'done' | 'now' | 'next';
export type TransitTrackTone = 'rail' | 'surface';

/**
 * Classes per tone and state. `rail` sits on the sidebar-colored panel (auth page, Home hero),
 * `surface` the light look (Practice quiz, Level line on Progress).
 */
const styles = {
  rail: {
    line: 'top-1.75 h-0.5 bg-rail-line',
    fill: 'top-1.75 h-0.5 bg-rail-ink',
    stop: {
      done: 'bg-rail-ink',
      now: 'bg-accent ring-3 ring-accent/30',
      next: 'bg-rail border-2 border-rail-muted',
    },
    exam: {
      done: 'bg-rail-ink',
      now: 'bg-accent ring-3 ring-accent/30',
      next: 'bg-rail border-3 border-double border-rail-muted',
    },
    examShape: 'rounded-full',
    label: { done: 'text-rail-muted', now: 'font-bold text-rail-ink', next: 'text-faint' },
  },
  surface: {
    line: 'top-1.5 h-0.75 rounded-xs bg-line',
    fill: 'top-1.5 h-0.75 rounded-xs bg-ink',
    stop: {
      done: 'bg-ink border-3 border-ink',
      now: 'bg-accent border-3 border-card ring-3 ring-accent',
      next: 'bg-card border-3 border-line',
    },
    exam: {
      done: 'bg-ink border-3 border-ink',
      now: 'bg-accent border-3 border-card ring-3 ring-accent',
      next: 'bg-card border-3 border-line',
    },
    examShape: 'rounded-md',
    label: { done: 'text-muted', now: 'font-bold text-ink', next: 'text-faint' },
  },
} as const;

/**
 * A course drawn as a transit line: stops spread evenly, the line filled up to the current stop.
 * Stops before `current` are done, `current` is "you are here", the rest are still ahead.
 *
 * <app-transit-track label="Course progress" [stops]="stops" [current]="2" />
 */
@Component({
  selector: 'app-transit-track',
  host: {
    role: 'group',
    '[attr.aria-label]': 'label()',
    class: 'block',
  },
  template: `
    <div class="relative h-4" aria-hidden="true">
      <span class="absolute inset-x-2" [class]="style().line"></span>
      <span
        class="absolute left-2 transition-[width] duration-300 motion-reduce:transition-none"
        [class]="style().fill"
        [style.width]="'calc((100% - 1rem) * ' + offset(current()) + ')'"
      ></span>
      @for (stop of stops(); track $index; let i = $index) {
        <span
          class="absolute"
          [class]="stopClasses(stop, i)"
          [style.left]="'calc((100% - 1rem) * ' + offset(i) + (stop.exam ? ' - 0.125rem)' : ')')"
        ></span>
      }
    </div>

    <ol class="relative mt-2 h-5 text-xs lg:mt-3 lg:text-sm" [class.sr-only]="!labels()">
      @for (stop of stops(); track $index; let i = $index, first = $first, last = $last) {
        <li
          class="absolute whitespace-nowrap"
          [class]="labelClasses(stop, i, first, last)"
          [style.left]="
            first ? '0' : last ? null : 'calc(0.5rem + (100% - 1rem) * ' + offset(i) + ')'
          "
          [style.right]="last ? '0' : null"
          [attr.aria-current]="state(i) === 'now' ? 'step' : null"
        >
          {{ stop.name }}
        </li>
      }
    </ol>
  `,
})
export class TransitTrack {
  readonly stops = input.required<readonly TransitStop[]>();
  /** Index of the stop you are at. */
  readonly current = input.required<number>();
  readonly tone = input<TransitTrackTone>('rail');
  /** Names the track for screen readers, e.g. "Course progress". */
  readonly label = input<string>();
  /** Show stop names under the track. When false they are still read out by screen readers. */
  readonly labels = input(true, { transform: booleanAttribute });

  protected readonly style = computed(() => styles[this.tone()]);

  /** Position of a stop along the line, from 0 (first) to 1 (last). */
  protected offset(index: number): number {
    const count = this.stops().length;
    return count > 1 ? Math.min(1, Math.max(0, index / (count - 1))) : 0;
  }

  protected state(index: number): TransitStopState {
    const current = this.current();
    return index < current ? 'done' : index === current ? 'now' : 'next';
  }

  protected stopClasses(stop: TransitStop, index: number): string {
    const style = this.style();
    const state = this.state(index);
    return stop.exam
      ? `-top-0.5 size-5 ${style.examShape} ${style.exam[state]}`
      : `top-0 size-4 rounded-full ${style.stop[state]}`;
  }

  protected labelClasses(stop: TransitStop, index: number, first: boolean, last: boolean): string {
    const visibility =
      stop.label === 'hidden' ? 'sr-only' : stop.label === 'wide' ? 'max-sm:sr-only' : '';
    const centered = first || last ? '' : '-translate-x-1/2';
    return `${this.style().label[this.state(index)]} ${centered} ${visibility}`;
  }
}
