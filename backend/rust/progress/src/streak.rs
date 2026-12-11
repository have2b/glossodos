//! Streaks: days in a row with at least one finished lesson, exam or review.

use chrono::{Days, NaiveDate};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Streak {
    pub current: i32,
    pub best: i32,
    pub last_active: NaiveDate,
}

/// The streak after activity on `day`. An event for a day before the last active one (a late
/// delivery) leaves it as it is.
pub fn after_activity(previous: Option<Streak>, day: NaiveDate) -> Streak {
    let Some(prev) = previous else {
        return Streak {
            current: 1,
            best: 1,
            last_active: day,
        };
    };
    if day <= prev.last_active {
        return prev;
    }
    let current = if prev.last_active.checked_add_days(Days::new(1)) == Some(day) {
        prev.current + 1
    } else {
        1
    };
    Streak {
        current,
        best: prev.best.max(current),
        last_active: day,
    }
}

/// What the streak shows on `today`: still alive when the last active day is today or yesterday
/// ("one lesson today keeps it alive"), else 0.
#[allow(dead_code)] // read by the endpoints (next step)
pub fn current_on(streak: Option<Streak>, today: NaiveDate) -> i32 {
    match streak {
        Some(s) if s.last_active.checked_add_days(Days::new(1)) >= Some(today) => s.current,
        _ => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 12, day).unwrap()
    }

    #[test]
    fn consecutive_days_grow_the_streak() {
        let mut s = after_activity(None, d(1));
        s = after_activity(Some(s), d(1));
        assert_eq!(s.current, 1, "twice the same day counts once");
        s = after_activity(Some(s), d(2));
        s = after_activity(Some(s), d(3));
        assert_eq!((s.current, s.best), (3, 3));
    }

    #[test]
    fn a_missed_day_starts_over_but_keeps_the_best() {
        let mut s = after_activity(None, d(1));
        s = after_activity(Some(s), d(2));
        s = after_activity(Some(s), d(4));
        assert_eq!((s.current, s.best), (1, 2));
    }

    #[test]
    fn late_events_do_not_rewind() {
        let s = after_activity(Some(after_activity(None, d(5))), d(3));
        assert_eq!(s.last_active, d(5));
    }

    #[test]
    fn the_streak_is_alive_until_a_whole_day_is_missed() {
        let s = Some(Streak {
            current: 7,
            best: 9,
            last_active: d(10),
        });
        assert_eq!(current_on(s, d(10)), 7);
        assert_eq!(current_on(s, d(11)), 7, "today isn't over yet");
        assert_eq!(current_on(s, d(12)), 0);
        assert_eq!(current_on(None, d(12)), 0);
    }

    #[test]
    fn months_and_years_roll_over() {
        let dec31 = NaiveDate::from_ymd_opt(2026, 12, 31).unwrap();
        let jan1 = NaiveDate::from_ymd_opt(2027, 1, 1).unwrap();
        let s = after_activity(Some(after_activity(None, dec31)), jan1);
        assert_eq!(s.current, 2);
    }
}
