import { Component, booleanAttribute, computed, input } from '@angular/core';

/** Bao, the capybara conductor, in the pose that fits the moment. Files: public/mascot/<pose>.svg. */
export type MascotPose =
  /** Auth hero, onboarding, greetings. */
  | 'conductor'
  /** Next station, a lesson in progress. */
  | 'riding'
  /** All caught up, empty states. */
  | 'sleeping'
  /** A lesson passed, a goal reached. */
  | 'cheering'
  /** An exam failed, "try again". */
  | 'climbing'
  /** A ticket earned. */
  | 'stamping'
  /** 404, errors, a service that didn't answer. */
  | 'lost';

/**
 * The mascot, for comic moments only. Decorative by default (the text next to it says what
 * happened); give it `alt` when it carries meaning on its own. With `pop`, it bounces in.
 *
 * <app-mascot pose="sleeping" [size]="160" pop />
 */
@Component({
  selector: 'app-mascot',
  host: { class: 'inline-block shrink-0 select-none' },
  template: `<img
    [src]="'mascot/' + pose() + '.svg'"
    [alt]="alt()"
    [attr.aria-hidden]="alt() ? null : 'true'"
    [width]="size()"
    [height]="height()"
    [class]="pop() ? 'animate-comic-in' : ''"
    draggable="false"
    decoding="async"
  />`,
})
export class Mascot {
  readonly pose = input<MascotPose>('conductor');
  /** Width in px; the art is a little taller than wide. */
  readonly size = input(120);
  readonly alt = input('');
  readonly pop = input(false, { transform: booleanAttribute });

  protected readonly height = computed(() => Math.round((this.size() * 164) / 160));
}
