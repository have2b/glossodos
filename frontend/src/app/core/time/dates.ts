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
