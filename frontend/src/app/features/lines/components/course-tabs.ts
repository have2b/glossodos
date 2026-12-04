import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { LineColor } from '../../../core/api/models';
import { lineColor } from '../line-color';

export interface CourseTab {
  id: string;
  name: string;
  tag: string;
  color: LineColor;
}

const pill =
  'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-line bg-card py-1.5 pr-3 pl-1.5 text-sm font-medium whitespace-nowrap transition-colors hover:border-line-strong hover:bg-soft';
// The open line: a stronger border on the soft gray, like a selected dashboard tab.
const pressed = 'border-line-strong! bg-soft! shadow-[inset_0_0_0_1px_var(--line-strong)]';
const badge =
  'grid size-6 place-items-center rounded-md font-display text-[11px] font-bold text-white';

/**
 * The learner's lines as pills with the level badge in the line color, plus "New line".
 * Each pill is a link to that line; the open one is marked as the current page.
 */
@Component({
  imports: [RouterLink],
  selector: 'app-course-tabs',
  host: { class: 'block' },
  template: `
    <nav
      class="-mx-1 flex gap-2 overflow-x-auto px-1 pt-0.5 pb-1 [scrollbar-width:none]"
      i18n-aria-label="@@lines.tabs.label"
      aria-label="Your lines"
    >
      @for (course of courses(); track course.id) {
        <a
          [class]="course.id === current() ? pill + ' ' + pressed : pill"
          [routerLink]="['/lines', course.id]"
          [attr.aria-current]="course.id === current() ? 'page' : null"
        >
          <i [class]="badge" [style.background]="color(course.color)" aria-hidden="true">{{
            course.tag
          }}</i>
          {{ course.name }}
        </a>
      }
      <button type="button" [class]="pill" (click)="add.emit()">
        <i [class]="badge" class="bg-faint" aria-hidden="true">+</i>
        <ng-container i18n="@@lines.tabs.new">New line</ng-container>
      </button>
    </nav>
  `,
})
export class CourseTabs {
  readonly courses = input.required<readonly CourseTab[]>();
  /** Id of the line on screen. */
  readonly current = input<string | null>(null);
  /** "New line" was pressed. */
  readonly add = output();

  protected readonly pill = pill;
  protected readonly pressed = pressed;
  protected readonly badge = badge;
  protected readonly color = lineColor;
}
