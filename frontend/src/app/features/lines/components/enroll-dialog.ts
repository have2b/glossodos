import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { Button } from '../../../shared/ui/button/button';
import { LinesService } from '../data/lines.service';
import { lineColor } from '../line-color';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';

/**
 * "New line": a modal listing the courses the learner doesn't follow yet. Picking one enrolls them
 * at its first station and emits the course id. Escape or Cancel closes it, and focus goes back
 * to whatever opened it.
 *
 * <app-enroll-dialog #enroll [enrolled]="ids" (enrolled)="open($event)" />
 * <button (click)="enroll.open()">New line</button>
 */
@Component({
  imports: [Button, Skeleton],
  selector: 'app-enroll-dialog',
  template: `
    <dialog
      #dialog
      class="m-auto max-h-[90dvh] w-[min(92vw,440px)] overflow-y-auto rounded-xl bg-popover p-5 text-ink shadow-pop backdrop:bg-backdrop open:animate-scale-in open:backdrop:animate-fade-in"
      aria-labelledby="enroll-title"
      (close)="onClose()"
    >
      <h2 id="enroll-title" class="text-lg font-semibold" i18n="@@lines.enroll.title">
        Start a new line
      </h2>
      <p class="mt-1 text-sm text-muted" i18n="@@lines.enroll.subtitle">
        You start at the first station and can switch lines any time.
      </p>

      @if (courses.isLoading()) {
        <div class="mt-4 flex flex-col gap-2" role="status" aria-busy="true">
          <span class="sr-only" i18n="@@lines.loading">Loading…</span>
          @for (i of [1, 2]; track i) {
            <app-skeleton class="h-18" />
          }
        </div>
      } @else if (courses.error()) {
        <p class="mt-4 text-sm text-bad" role="alert" i18n="@@lines.enroll.loadFailed">
          The courses couldn't be loaded. Try again in a moment.
        </p>
      } @else if (available().length === 0) {
        <p class="mt-4 text-sm text-muted" i18n="@@lines.enroll.none">
          You already follow every line there is.
        </p>
      } @else {
        <ul class="mt-4 flex flex-col gap-2">
          @for (course of available(); track course.id) {
            <li>
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-3 rounded-lg bg-card p-3 text-left shadow-card transition-[background-color,scale] duration-150 hover:bg-card-hover active:scale-99 disabled:cursor-wait disabled:opacity-60"
                [disabled]="busy() !== null"
                (click)="enroll(course.id)"
              >
                <i
                  class="grid size-10 shrink-0 place-items-center rounded-md text-sm font-bold text-white not-italic"
                  [style.background]="color(course.color)"
                  aria-hidden="true"
                  >{{ course.tag }}</i
                >
                <span class="min-w-0 flex-1">
                  <b class="block" [attr.lang]="course.targetLanguage"
                    >{{ course.name }} {{ course.level }}</b
                  >
                  <small class="text-[13px] text-muted" i18n="@@lines.enroll.size"
                    >{course.stations, plural,
                      =1 {1 station}
                      other {{{ course.stations }} stations}
                    }
                    · {course.zones, plural, =1 {1 zone} other {{{ course.zones }} zones}}</small
                  >
                </span>
              </button>
            </li>
          }
        </ul>
      }

      @if (failed()) {
        <p class="mt-3 text-sm text-bad" role="alert" i18n="@@lines.enroll.failed">
          That didn't work. Please try again.
        </p>
      }

      <div class="mt-5 flex justify-end">
        <button appButton variant="secondary" type="button" class="px-4" (click)="close()">
          <ng-container i18n="@@lines.enroll.cancel">Cancel</ng-container>
        </button>
      </div>
    </dialog>
  `,
})
export class EnrollDialog {
  private readonly lines = inject(LinesService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** Ids of the courses the learner already follows; those are left out. */
  readonly enrolled = input<readonly string[]>([]);
  /** The learner enrolled in this course. */
  readonly enrolledIn = output<string>({ alias: 'enrolled' });

  private readonly opened = signal(false);
  /** Course being enrolled in. */
  protected readonly busy = signal<string | null>(null);
  protected readonly failed = signal(false);
  private returnFocus: HTMLElement | null = null;

  /** Loaded the first time the dialog opens. */
  protected readonly courses = rxResource({
    params: () => (this.opened() ? true : undefined),
    stream: () => this.lines.courses(),
  });

  protected readonly available = computed(() => {
    const enrolled = new Set(this.enrolled());
    return (this.courses.value() ?? []).filter((c) => !enrolled.has(c.id));
  });

  protected readonly color = lineColor;

  open(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) return;
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.failed.set(false);
    if (this.courses.error()) this.courses.reload();
    this.opened.set(true);
    dialog.showModal();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected onClose(): void {
    this.returnFocus?.focus();
    this.returnFocus = null;
  }

  protected async enroll(courseId: string): Promise<void> {
    this.busy.set(courseId);
    this.failed.set(false);
    try {
      await firstValueFrom(this.lines.enroll(courseId));
      this.returnFocus = null;
      this.close();
      this.enrolledIn.emit(courseId);
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(null);
    }
  }
}
