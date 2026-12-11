import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import type { Ticket } from '../../../core/api/models';
import { ticketIcon } from '../../../core/tickets/ticket-icons';
import { ticketText } from '../../../core/tickets/ticket-text';
import { Card } from '../../../shared/ui/card/card';

interface TicketView {
  code: string;
  icon: ReturnType<typeof ticketIcon>;
  name: string;
  /** The date it was earned, or what earns it while locked. */
  line: string;
  earned: boolean;
}

/**
 * The learner's tickets (achievements), earned ones first. An earned ticket is a little paper
 * ticket in the complete color: an icon stub, a dashed tear line with punched notches, its name and
 * date. A locked one is gray and says what earns it.
 */
@Component({
  selector: 'app-tickets-card',
  imports: [Card, LucideDynamicIcon],
  template: `
    <app-card i18n-heading="@@profile.tickets.title" heading="Tickets">
      <span card-action class="meta text-xs text-muted" data-count
        >{{ earned() }} / {{ total() }}</span
      >
      <ul class="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        @for (ticket of views(); track ticket.code) {
          <li
            class="relative flex min-h-14 items-stretch overflow-hidden rounded-md"
            [class]="ticket.earned ? 'bg-complete-soft text-ink' : 'bg-soft text-faint'"
            [attr.data-earned]="ticket.earned"
          >
            <span
              class="grid w-11 shrink-0 place-items-center"
              [class]="ticket.earned ? 'text-complete' : 'text-faint'"
              aria-hidden="true"
            >
              <svg [lucideIcon]="ticket.icon" [size]="18"></svg>
            </span>
            <!-- The tear line, with a notch punched at each end. -->
            <span
              class="relative w-0 border-l border-dashed"
              [class]="ticket.earned ? 'border-complete/50' : 'border-line-strong'"
              aria-hidden="true"
            >
              <span class="absolute -top-1.5 -left-1.5 size-3 rounded-full bg-card"></span>
              <span class="absolute -bottom-1.5 -left-1.5 size-3 rounded-full bg-card"></span>
            </span>
            <span class="min-w-0 flex-1 px-2.5 py-2">
              <span class="block text-[13px] leading-tight font-semibold">{{ ticket.name }}</span>
              <span
                class="mt-0.5 block text-[11px] leading-snug"
                [class.meta]="ticket.earned"
                [class.text-muted]="ticket.earned"
              >
                @if (ticket.earned) {
                  <span class="sr-only" i18n="@@profile.tickets.earnedOn">Earned on</span>
                } @else {
                  <span class="sr-only" i18n="@@profile.tickets.locked">Locked:</span>
                }
                {{ ticket.line }}
              </span>
            </span>
          </li>
        }
      </ul>
    </app-card>
  `,
})
export class TicketsCard {
  readonly tickets = input.required<Ticket[]>();
  readonly earned = input.required<number>();
  readonly total = input.required<number>();

  private readonly dates = new Intl.DateTimeFormat(inject(LOCALE_ID), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  /** Earned first (newest first), then locked in the catalogue's order. */
  protected readonly views = computed<TicketView[]>(() => {
    const earned = this.tickets()
      .filter((t) => t.earnedAt)
      .sort((a, b) => b.earnedAt!.localeCompare(a.earnedAt!));
    const locked = this.tickets().filter((t) => !t.earnedAt);
    return [...earned, ...locked].map((t) => {
      const text = ticketText(t.code);
      return {
        code: t.code,
        icon: ticketIcon(t.icon),
        name: text.name,
        line: t.earnedAt ? this.dates.format(new Date(t.earnedAt)) : text.description,
        earned: !!t.earnedAt,
      };
    });
  });
}
