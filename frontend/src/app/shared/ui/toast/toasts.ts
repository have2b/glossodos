import { Component, inject } from '@angular/core';
import { IconButton } from '../icon-button/icon-button';
import { ToastService } from './toast.service';

const tones = {
  info: 'text-accent',
  good: 'text-good',
  bad: 'text-bad',
};

/**
 * The toasts of `ToastService`. The root component shows them on every page, so the icons are inline
 * SVG (Lucide's shapes): importing `@lucide/angular` here would add ~100 kB to the first download.
 * Stacked at the bottom of the screen (above the tab bar on phones).
 * The list is a polite live region: new toasts are announced without moving focus.
 */
@Component({
  selector: 'app-toasts',
  imports: [IconButton],
  host: {
    class:
      'pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 sm:bottom-6',
  },
  template: `
    <ol class="flex w-full max-w-sm flex-col gap-2" aria-live="polite" aria-relevant="additions">
      @for (toast of toasts.toasts(); track toast.id) {
        <li
          class="bg-card text-ink shadow-card pointer-events-auto flex items-start gap-2.5 rounded-lg py-2.5 pr-2 pl-3 text-sm motion-safe:animate-rise-in"
          [attr.data-tone]="toast.tone"
        >
          <span [class]="'mt-0.5 shrink-0 ' + tone(toast.tone)" aria-hidden="true">
            @switch (toast.tone) {
              @case ('good') {
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              }
              @case ('bad') {
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" x2="12" y1="8" y2="12" />
                  <line x1="12" x2="12.01" y1="16" y2="16" />
                </svg>
              }
              @default {
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 16v-4" />
                  <path d="M12 8h.01" />
                </svg>
              }
            }
          </span>
          <p class="min-w-0 flex-1 py-0.5">{{ toast.text }}</p>
          <button
            appIconButton
            tone="rail"
            type="button"
            class="-my-1"
            i18n-aria-label="@@ui.toast.dismiss"
            aria-label="Dismiss"
            (click)="toasts.dismiss(toast.id)"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </li>
      }
    </ol>
  `,
})
export class Toasts {
  protected readonly toasts = inject(ToastService);
  protected tone(t: keyof typeof tones): string {
    return tones[t];
  }
}
