import { Component, input } from '@angular/core';

/**
 * A comic sound word ("DING!", "TOOT TOOT!") stamped on at an angle. Purely decorative: the real
 * message is said elsewhere, so it is hidden from screen readers. Pops in with the elastic ease
 * (and simply appears with reduced motion).
 *
 * <app-sfx tone="good">DING!</app-sfx>
 */
@Component({
  selector: 'app-sfx',
  host: {
    'aria-hidden': 'true',
    class:
      'inline-block animate-sfx font-comic text-3xl leading-none tracking-wide [paint-order:stroke_fill] [-webkit-text-stroke:5px_var(--ink)] select-none',
    '[class.text-progress]': "tone() === 'progress'",
    '[class.text-good]': "tone() === 'good'",
    '[class.text-bad]': "tone() === 'bad'",
    '[class.text-accent]': "tone() === 'accent'",
    '[class.text-complete]': "tone() === 'complete'",
    '[style.--sfx-tilt]': 'tilt() + "deg"',
  },
  template: '<ng-content />',
})
export class Sfx {
  readonly tone = input<'progress' | 'good' | 'bad' | 'accent' | 'complete'>('progress');
  /** Rotation in degrees. */
  readonly tilt = input(-8);
}
