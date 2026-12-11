/**
 * When a card comes back, as a short label in the UI language: "< 1 min", "6 min", "3 h", "1 day",
 * "4 days", "2 mo". Rounded, since the buttons only need a feel for the gap.
 */
export function formatInterval(seconds: number, locale: string): string {
  const unit = (value: number, unit: 'minute' | 'hour' | 'day' | 'month' | 'year') =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(value);
  if (seconds < 60) return `< ${unit(1, 'minute')}`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return unit(minutes, 'minute');
  const hours = Math.round(seconds / 3600);
  if (hours < 24) return unit(hours, 'hour');
  const days = Math.round(seconds / 86_400);
  if (days < 31) return unit(days, 'day');
  const months = Math.round(days / 30.4);
  if (months < 12) return unit(months, 'month');
  return unit(Math.round((days / 365) * 10) / 10, 'year');
}
