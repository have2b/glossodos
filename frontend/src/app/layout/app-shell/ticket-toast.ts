import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import type { TicketCode } from '../../core/api/models';
import { SoundService } from '../../core/audio/sound.service';
import { ticketIcon } from '../../core/tickets/ticket-icons';
import { ticketText } from '../../core/tickets/ticket-text';
import { IconButton } from '../../shared/ui/icon-button/icon-button';
import { Mascot } from '../../shared/ui/mascot/mascot';
import { Sfx } from '../../shared/ui/sfx/sfx';
import { ShellDataService } from './shell-data.service';

/** How long a ticket stays before the next one (or nothing) takes its place. */
export const TICKET_TOAST_MS = 6000;

/**
 * A comic moment for a ticket just earned: Bao stamps it, "STAMP!", and the ticket slides in. The
 * shell's data lists new tickets after a lesson or a review; each shows once, one at a time, and is
 * marked seen as it shows. A polite live region says the ticket's name.
 */
@Component({
  selector: 'app-ticket-toast',
  imports: [IconButton, LucideDynamicIcon, Mascot, Sfx],
  host: {
    class:
      'pointer-events-none fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 sm:right-6 sm:bottom-6',
  },
  template: `
    <div aria-live="polite">
      @if (current(); as t) {
        <div
          class="halftone pointer-events-auto relative flex w-[min(88vw,320px)] items-center gap-3 rounded-xl bg-card p-3 pr-9 shadow-pop motion-safe:animate-comic-in"
          data-ticket-toast
        >
          <app-mascot pose="stamping" [size]="64" class="shrink-0" />
          <div class="min-w-0">
            <p class="display text-lg leading-none text-complete" i18n="@@tickets.toast.title">
              New ticket!
            </p>
            <p class="mt-1 flex items-center gap-1.5 text-sm font-semibold">
              <svg
                [lucideIcon]="t.icon"
                [size]="16"
                class="shrink-0 text-complete"
                aria-hidden="true"
              ></svg>
              {{ t.name }}
            </p>
            <p class="text-xs text-muted">{{ t.description }}</p>
          </div>
          <app-sfx tone="complete" [tilt]="10" class="absolute -top-4 right-6 text-2xl"
            >STAMP!</app-sfx
          >
          <button
            appIconButton
            tone="rail"
            type="button"
            class="absolute top-1.5 right-1.5"
            i18n-aria-label="@@ui.toast.dismiss"
            aria-label="Dismiss"
            (click)="next()"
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
        </div>
      }
    </div>
  `,
})
export class TicketToast {
  private readonly shell = inject(ShellDataService);
  private readonly sound = inject(SoundService);

  /** Codes shown in this tab, so a refresh before "seen" lands doesn't show them twice. */
  private readonly shown = new Set<string>();
  private readonly queue = signal<{ code: TicketCode; icon: string }[]>([]);
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly current = computed(() => {
    const first = this.queue()[0];
    if (!first) return null;
    const text = ticketText(first.code);
    return { code: first.code, icon: ticketIcon(first.icon), ...text };
  });

  constructor() {
    effect(() => {
      const fresh = this.shell.data().newTickets.filter((t) => !this.shown.has(t.code));
      if (fresh.length === 0) return;
      for (const t of fresh) this.shown.add(t.code);
      untracked(() => {
        this.shell.ticketsSeen(fresh.map((t) => t.code));
        const idle = this.queue().length === 0;
        this.queue.update((q) => [...q, ...fresh]);
        if (idle) this.present();
      });
    });
  }

  /** Dismisses the ticket showing and brings the next. */
  protected next(): void {
    clearTimeout(this.timer);
    this.queue.update((q) => q.slice(1));
    if (this.queue().length > 0) this.present();
  }

  private present(): void {
    this.sound.play('ticket');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.next(), TICKET_TOAST_MS);
  }
}
