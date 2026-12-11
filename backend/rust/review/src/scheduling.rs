//! FSRS scheduling with `rs-fsrs`: what each rating would do to a card, and applying one.
//!
//! Fuzz is off, so the interval shown on a button is exactly what that rating schedules.

use chrono::{DateTime, Utc};
use rs_fsrs::{Card, FSRS, Parameters, Rating, State};
use serde::Serialize;
use utoipa::ToSchema;

/// A card's FSRS memory state, as stored in `cards`.
#[derive(Debug, Clone, PartialEq)]
pub struct Memory {
    pub state: CardState,
    pub due: DateTime<Utc>,
    pub stability: f64,
    pub difficulty: f64,
    pub elapsed_days: i64,
    pub scheduled_days: i64,
    pub reps: i32,
    pub lapses: i32,
    pub last_review: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum CardState {
    New,
    Learning,
    Review,
    Relearning,
}

impl CardState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::New => "new",
            Self::Learning => "learning",
            Self::Review => "review",
            Self::Relearning => "relearning",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "learning" => Self::Learning,
            "review" => Self::Review,
            "relearning" => Self::Relearning,
            _ => Self::New,
        }
    }

    fn from_fsrs(state: State) -> Self {
        match state {
            State::New => Self::New,
            State::Learning => Self::Learning,
            State::Review => Self::Review,
            State::Relearning => Self::Relearning,
        }
    }

    fn to_fsrs(self) -> State {
        match self {
            Self::New => State::New,
            Self::Learning => State::Learning,
            Self::Review => State::Review,
            Self::Relearning => State::Relearning,
        }
    }
}

impl Memory {
    /// A card nobody has reviewed yet, due now.
    #[cfg(test)]
    pub fn new_card(now: DateTime<Utc>) -> Self {
        Self {
            state: CardState::New,
            due: now,
            stability: 0.0,
            difficulty: 0.0,
            elapsed_days: 0,
            scheduled_days: 0,
            reps: 0,
            lapses: 0,
            last_review: None,
        }
    }

    fn to_fsrs(&self, now: DateTime<Utc>) -> Card {
        Card {
            due: self.due,
            stability: self.stability,
            difficulty: self.difficulty,
            elapsed_days: self.elapsed_days,
            scheduled_days: self.scheduled_days,
            reps: self.reps,
            lapses: self.lapses,
            state: self.state.to_fsrs(),
            last_review: self.last_review.unwrap_or(now),
        }
    }

    fn from_fsrs(card: &Card) -> Self {
        Self {
            state: CardState::from_fsrs(card.state),
            due: card.due,
            stability: card.stability,
            difficulty: card.difficulty,
            elapsed_days: card.elapsed_days,
            scheduled_days: card.scheduled_days,
            reps: card.reps,
            lapses: card.lapses,
            last_review: Some(card.last_review),
        }
    }
}

/// 1 Again, 2 Hard, 3 Good, 4 Easy.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Grade(Rating);

impl Grade {
    pub fn from_number(n: u8) -> Option<Self> {
        Some(Self(match n {
            1 => Rating::Again,
            2 => Rating::Hard,
            3 => Rating::Good,
            4 => Rating::Easy,
            _ => return None,
        }))
    }

    pub fn number(self) -> u8 {
        self.0 as u8
    }
}

/// When the card comes back for each rating, in seconds from now (keys "1"–"4" in JSON).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
pub struct Intervals {
    #[serde(rename = "1")]
    pub again: i64,
    #[serde(rename = "2")]
    pub hard: i64,
    #[serde(rename = "3")]
    pub good: i64,
    #[serde(rename = "4")]
    pub easy: i64,
}

#[derive(Clone)]
pub struct Scheduler {
    fsrs: FSRS,
}

impl Scheduler {
    /// `retention` is the desired chance of remembering a card when it comes back (0.9).
    pub fn new(retention: f64) -> Self {
        Self {
            fsrs: FSRS::new(Parameters {
                request_retention: retention.clamp(0.7, 0.99),
                enable_fuzz: false,
                ..Parameters::default()
            }),
        }
    }

    /// The four outcomes at once: the labels on the rating buttons.
    pub fn intervals(&self, memory: &Memory, now: DateTime<Utc>) -> Intervals {
        let log = self.fsrs.repeat(memory.to_fsrs(now), now);
        let secs = |r: Rating| (log[&r].card.due - now).num_seconds().max(0);
        Intervals {
            again: secs(Rating::Again),
            hard: secs(Rating::Hard),
            good: secs(Rating::Good),
            easy: secs(Rating::Easy),
        }
    }

    /// The card after `grade`.
    pub fn review(&self, memory: &Memory, grade: Grade, now: DateTime<Utc>) -> Memory {
        let info = self.fsrs.next(memory.to_fsrs(now), now, grade.0);
        Memory::from_fsrs(&info.card)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{Duration, TimeZone};

    fn now() -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 12, 11, 8, 0, 0).unwrap()
    }

    fn assert_ordered(i: Intervals) {
        assert!(
            i.again < i.hard && i.hard < i.good && i.good < i.easy,
            "{i:?}"
        );
    }

    #[test]
    fn new_card_intervals_grow_with_the_rating() {
        let s = Scheduler::new(0.9);
        let i = s.intervals(&Memory::new_card(now()), now());
        assert_ordered(i);
        assert!(i.again <= 60, "again comes back within a minute: {i:?}");
        assert!(i.easy >= 86_400, "easy skips to days: {i:?}");
    }

    #[test]
    fn review_card_intervals_grow_with_the_rating() {
        let s = Scheduler::new(0.9);
        let mut m = Memory::new_card(now());
        let mut t = now();
        // Good a few times, waiting until due each time, graduates the card to review.
        for _ in 0..4 {
            m = s.review(&m, Grade::from_number(3).unwrap(), t);
            t = m.due + Duration::minutes(1);
        }
        assert_eq!(m.state, CardState::Review);
        assert_ordered(s.intervals(&m, t));
    }

    #[test]
    fn shown_interval_matches_what_is_scheduled() {
        let s = Scheduler::new(0.9);
        let m = Memory::new_card(now());
        let shown = s.intervals(&m, now());
        for (n, expected) in [
            (1, shown.again),
            (2, shown.hard),
            (3, shown.good),
            (4, shown.easy),
        ] {
            let after = s.review(&m, Grade::from_number(n).unwrap(), now());
            assert_eq!((after.due - now()).num_seconds(), expected, "rating {n}");
        }
    }

    #[test]
    fn again_on_a_review_card_is_a_lapse() {
        let s = Scheduler::new(0.9);
        let mut m = Memory::new_card(now());
        let mut t = now();
        while m.state != CardState::Review {
            m = s.review(&m, Grade::from_number(4).unwrap(), t);
            t = m.due + Duration::minutes(1);
        }
        let lapsed = s.review(&m, Grade::from_number(1).unwrap(), t);
        assert_eq!(lapsed.state, CardState::Relearning);
        assert_eq!(lapsed.lapses, 1);
    }

    #[test]
    fn ratings_outside_one_to_four_are_refused() {
        assert!(Grade::from_number(0).is_none());
        assert!(Grade::from_number(5).is_none());
        assert_eq!(Grade::from_number(4).unwrap().number(), 4);
    }
}
