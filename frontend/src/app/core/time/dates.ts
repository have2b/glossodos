import type { IsoDate } from '../api/models';

/** `2026-12-01` as a local date at midnight (not UTC, which can shift the weekday). */
export function localDate(iso: IsoDate): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Weekday names of `days` in `locale`, e.g. ["Mon", "Tue", …] or narrow ["M", "T", …]. */
export function weekdays(
  days: readonly IsoDate[],
  locale: string,
  width: 'short' | 'narrow' = 'short',
): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: width });
  return days.map((d) => format.format(localDate(d)));
}

/** Today in the browser's time zone, as `2026-12-01` (the zone the app sends to the services). */
export function todayIso(now = new Date()): IsoDate {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
