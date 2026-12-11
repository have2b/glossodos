import {
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { LucideTriangleAlert } from '@lucide/angular';
import { ApiError } from '../../../core/api/api-error';
import { Button } from '../button/button';
import { Card } from '../card/card';

/**
 * What a page shows when its data didn't load: what failed (`message`), why in plain words when the
 * error says (offline, busy, our side), and a retry. After a 429 the retry waits out Retry-After,
 * counting down. Extra actions go in the content.
 *
 * <app-error-state message="Home couldn't be loaded." [error]="home.error()" (retry)="home.reload()" />
 */
@Component({
  selector: 'app-error-state',
  imports: [Button, Card, LucideTriangleAlert],
  host: { class: 'block' },
  template: `
    <app-card role="alert">
      <div class="flex items-start gap-3">
        <svg
          lucideTriangleAlert
          [size]="20"
          class="mt-0.5 shrink-0 text-warn-ink"
          aria-hidden="true"
        ></svg>
        <div class="min-w-0">
          <p class="font-semibold">{{ message() }}</p>
          @if (reason(); as reason) {
            <p class="mt-1 text-sm text-muted">{{ reason }}</p>
          }
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <button appButton type="button" [disabled]="wait() > 0" (click)="retry.emit()">
              @if (wait() > 0) {
                <ng-container i18n="@@ui.error.retryIn">Try again in {{ wait() }} s</ng-container>
              } @else {
                <ng-container i18n="@@ui.error.retry">Try again</ng-container>
              }
            </button>
            <ng-content />
          </div>
        </div>
      </div>
    </app-card>
  `,
})
export class ErrorState {
  /** What failed, from the page's point of view. */
  readonly message = input.required<string>();
  /** The resource's error; an `ApiError` adds why, and a wait after a 429. */
  readonly error = input<unknown>(null);
  readonly retry = output<void>();

  protected readonly wait = signal(0);

  protected readonly reason = computed(() => {
    const error = this.error();
    if (!(error instanceof ApiError)) return null;
    switch (error.kind) {
      case 'network':
        return $localize`:@@ui.error.network:You seem to be offline, or Glossodos can’t be reached.`;
      case 'rate-limited':
        return $localize`:@@ui.error.busy:That was a lot of requests at once. Give it a moment.`;
      case 'server':
        return $localize`:@@ui.error.server:Something went wrong on our side.`;
      default:
        return null;
    }
  });

  constructor() {
    const browser = isPlatformBrowser(inject(PLATFORM_ID));
    let timer: ReturnType<typeof setInterval> | undefined;
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      const error = this.error();
      clearInterval(timer);
      const seconds = error instanceof ApiError ? (error.retryAfter ?? 0) : 0;
      this.wait.set(browser ? seconds : 0);
      if (browser && seconds > 0) {
        timer = setInterval(() => {
          this.wait.update((s) => Math.max(0, s - 1));
          if (this.wait() === 0) clearInterval(timer);
        }, 1000);
      }
    });
  }
}
