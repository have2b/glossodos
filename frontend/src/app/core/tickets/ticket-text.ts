import type { TicketCode } from '../api/models';

/** A ticket's name and what earns it, in the UI language. Achievements sends codes only. */
export interface TicketText {
  name: string;
  description: string;
}

export const TICKET_TEXT: Record<TicketCode, TicketText> = {
  'first-station': {
    name: $localize`:@@tickets.first-station.name:First station`,
    description: $localize`:@@tickets.first-station.description:Finish your first lesson.`,
  },
  'interchange-3': {
    name: $localize`:@@tickets.interchange-3.name:Three interchanges`,
    description: $localize`:@@tickets.interchange-3.description:Pass 3 interchange exams.`,
  },
  'early-train': {
    name: $localize`:@@tickets.early-train.name:Early train`,
    description: $localize`:@@tickets.early-train.description:Finish 5 lessons before 8 in the morning.`,
  },
  'rush-hour': {
    name: $localize`:@@tickets.rush-hour.name:Rush hour`,
    description: $localize`:@@tickets.rush-hour.description:Earn 100 XP in one day.`,
  },
  'night-line': {
    name: $localize`:@@tickets.night-line.name:Night line`,
    description: $localize`:@@tickets.night-line.description:Keep a 7-day streak.`,
  },
  terminus: {
    name: $localize`:@@tickets.terminus.name:Terminus`,
    description: $localize`:@@tickets.terminus.description:Reach the end of a line.`,
  },
  'word-collector': {
    name: $localize`:@@tickets.word-collector.name:Word collector`,
    description: $localize`:@@tickets.word-collector.description:Meet 100 new words.`,
  },
  'perfect-run': {
    name: $localize`:@@tickets.perfect-run.name:Perfect run`,
    description: $localize`:@@tickets.perfect-run.description:Finish a lesson without a mistake.`,
  },
  'review-streak': {
    name: $localize`:@@tickets.review-streak.name:Card shark`,
    description: $localize`:@@tickets.review-streak.description:Review 50 cards in one day.`,
  },
  'goal-week': {
    name: $localize`:@@tickets.goal-week.name:Goal week`,
    description: $localize`:@@tickets.goal-week.description:Reach your daily goal 7 days in a row.`,
  },
  'two-lines': {
    name: $localize`:@@tickets.two-lines.name:Change lines`,
    description: $localize`:@@tickets.two-lines.description:Practise on two lines.`,
  },
  comeback: {
    name: $localize`:@@tickets.comeback.name:Welcome back`,
    description: $localize`:@@tickets.comeback.description:Come back after a week or more away.`,
  },
};

/** Text for a code the app doesn't know yet (a ticket added on the server first). */
export function ticketText(code: string): TicketText {
  return (
    TICKET_TEXT[code as TicketCode] ?? {
      name: $localize`:@@tickets.unknown.name:New ticket`,
      description: '',
    }
  );
}
