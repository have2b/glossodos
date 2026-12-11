/**
 * The browser's IANA time zone (`Asia/Ho_Chi_Minh`). Services bucket days, limits and streaks by the
 * learner's local midnight, so requests that depend on "today" send it along.
 */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
