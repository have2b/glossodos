import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucidePlus } from '@lucide/angular';
import type { HomeLines } from '../../../core/api/models';
import { Card } from '../../../shared/ui/card/card';
import { ProgressBar } from '../../../shared/ui/progress-bar/progress-bar';
import { lineColor } from '../../lines/line-color';
import { languageOf } from '../course-language';

/** The lines the learner follows, how far along each is, and a way to start another. */
@Component({
  imports: [Card, LucidePlus, ProgressBar, RouterLink],
  selector: 'app-your-lines-card',
  host: { class: 'block' },
  template: `
    @let l = lines();
    <app-card class="h-full" i18n-heading="@@home.lines" heading="Your lines">
      <a card-action routerLink="/lines" i18n="@@home.lines.all">All lines</a>
      <ul class="flex flex-col gap-3.5">
        @for (e of l.enrolled; track e.course.id) {
          <li>
            <a
              [routerLink]="['/lines', e.course.id]"
              class="group -m-1.5 block rounded-md p-1.5 transition-colors hover:bg-soft"
            >
              <div class="flex items-baseline justify-between gap-3">
                <span class="flex min-w-0 items-center gap-2 font-semibold">
                  <span
                    class="size-2.5 shrink-0 rounded-full"
                    [style.background]="color(e.course.color)"
                    aria-hidden="true"
                  ></span>
                  <span class="truncate" [attr.lang]="lang(e.course.id)">{{ e.course.name }}</span>
                  <span class="meta">{{ e.course.level }}</span>
                </span>
                <span class="meta">{{ e.percent }}%</span>
              </div>
              <app-progress-bar
                class="mt-2"
                [value]="e.percent"
                [color]="e.course.color"
                [label]="e.course.name + ' ' + e.course.level"
              />
              <p class="mt-1.5 truncate text-xs text-muted">
                <ng-container i18n="@@home.lines.station"
                  >Station {{ e.station }} of {{ e.stations }}</ng-container
                >
                @if (e.next) {
                  · <span [attr.lang]="lang(e.course.id)">{{ e.next }}</span>
                }
              </p>
            </a>
          </li>
        }
      </ul>

      @if (l.more.count > 0) {
        <button
          type="button"
          class="mt-4 flex w-full items-center gap-3 rounded-md border border-dashed border-line-strong p-3 text-left transition-colors hover:bg-soft"
          (click)="add.emit()"
        >
          <span
            class="grid size-8 shrink-0 place-items-center rounded-md bg-soft"
            aria-hidden="true"
          >
            <svg lucidePlus [size]="16"></svg>
          </span>
          <span class="min-w-0">
            <span class="block text-sm font-semibold" i18n="@@home.lines.new"
              >Start a new line</span
            >
            <span class="block truncate text-xs text-muted">{{ l.more.examples.join(' · ') }}</span>
          </span>
        </button>
      }
    </app-card>
  `,
})
export class YourLinesCard {
  readonly lines = input.required<HomeLines>();
  /** "Start a new line" was pressed. */
  readonly add = output();

  protected readonly color = lineColor;
  protected readonly lang = languageOf;
}
