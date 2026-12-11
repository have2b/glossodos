//! The learner's local day: daily limits, goals and streaks turn at their midnight, not UTC's.

use chrono::{DateTime, NaiveDate, SecondsFormat, Utc};
use chrono_tz::Tz;

/// An IANA zone name (`Asia/Ho_Chi_Minh`); unknown names fall back to UTC.
pub fn zone(name: &str) -> Tz {
    name.parse().unwrap_or(Tz::UTC)
}

/// Whether `name` is a zone we know.
pub fn is_zone(name: &str) -> bool {
    name.parse::<Tz>().is_ok()
}

pub fn local_date(now: DateTime<Utc>, tz: Tz) -> NaiveDate {
    now.with_timezone(&tz).date_naive()
}

/// RFC 3339 with the zone's offset at that moment (`2026-12-11T19:30:05+07:00`).
pub fn local_time(now: DateTime<Utc>, tz: Tz) -> String {
    now.with_timezone(&tz)
        .to_rfc3339_opts(SecondsFormat::Secs, false)
}

/// The calendar date of an RFC 3339 time on the clock it was written in
/// (`2026-12-04T23:30:00+07:00` → 2026-12-04), as events carry the learner's local time.
pub fn date_of_local_time(local_time: &str) -> Option<NaiveDate> {
    DateTime::parse_from_rfc3339(local_time)
        .ok()
        .map(|t| t.date_naive())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn the_day_turns_at_local_midnight() {
        let tz = zone("Asia/Ho_Chi_Minh"); // UTC+7
        let before = Utc.with_ymd_and_hms(2026, 12, 11, 16, 59, 0).unwrap();
        let after = Utc.with_ymd_and_hms(2026, 12, 11, 17, 0, 0).unwrap();
        assert_eq!(
            local_date(before, tz),
            NaiveDate::from_ymd_opt(2026, 12, 11).unwrap()
        );
        assert_eq!(
            local_date(after, tz),
            NaiveDate::from_ymd_opt(2026, 12, 12).unwrap()
        );
    }

    #[test]
    fn unknown_zones_are_utc() {
        assert_eq!(zone("Mars/Olympus"), Tz::UTC);
        assert!(!is_zone("Mars/Olympus"));
        assert!(is_zone("Europe/Berlin"));
    }

    #[test]
    fn an_event_counts_on_its_own_clock() {
        assert_eq!(
            date_of_local_time("2026-12-04T23:30:00+07:00"),
            NaiveDate::from_ymd_opt(2026, 12, 4)
        );
        assert_eq!(date_of_local_time("yesterday"), None);
    }

    #[test]
    fn local_time_carries_the_offset() {
        let t = Utc.with_ymd_and_hms(2026, 7, 1, 12, 0, 0).unwrap();
        assert_eq!(
            local_time(t, zone("Europe/Berlin")),
            "2026-07-01T14:00:00+02:00"
        );
    }
}
