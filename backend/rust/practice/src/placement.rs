//! Placement tests: a few questions from every zone of a course, easiest zone first. The learner
//! starts at the first zone they don't pass; passing every zone starts them in the last one, so the
//! line's final interchange still has to be taken.

use std::collections::BTreeMap;

use rand::rngs::StdRng;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::{
    building,
    peers::{CatalogStation, Exercise, Outline},
};

/// Questions asked per zone.
pub const PER_ZONE: usize = 3;

/// Share of a zone's questions to get right to pass it: 2 of 3.
pub const ZONE_PASS: f64 = 2.0 / 3.0;

/// The station id a course's placement sessions use (no course has a station by that name).
pub fn station_id(course: &str) -> String {
    format!("{course}:placement")
}

/// The station a placement session is snapshotted with: no XP, no pass mark, no words.
pub fn station(course: &str, questions: usize) -> CatalogStation {
    CatalogStation {
        id: station_id(course),
        course_id: course.to_owned(),
        zone_id: String::new(),
        kind: "placement".into(),
        title: String::new(),
        number: 0,
        minutes: 0,
        xp: 0,
        pass_mark: None,
        questions: questions as i32,
        word_ids: Vec::new(),
    }
}

/// The course's zones in line order, each with its first station.
pub fn zones(outline: &Outline) -> Vec<(String, String)> {
    let mut zones: Vec<(String, String)> = Vec::new();
    for stop in &outline.stations {
        if !zones.iter().any(|(zone, _)| zone == &stop.zone_id) {
            zones.push((stop.zone_id.clone(), stop.id.clone()));
        }
    }
    zones
}

/// Up to [`PER_ZONE`] questions per zone (mixing skills), zone by zone in line order. Each
/// question remembers its zone for scoring.
pub fn pick(pools: Vec<(String, Vec<Exercise>)>, rng: &mut StdRng) -> Vec<Exercise> {
    pools
        .into_iter()
        .flat_map(|(zone, pool)| {
            building::exam(pool, PER_ZONE, rng)
                .into_iter()
                .map(move |mut x| {
                    x.zone_id = Some(zone.clone());
                    x
                })
        })
        .collect()
}

/// What a finished placement decided.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Placement {
    pub start_zone_id: String,
    /// 1 for the line's first zone.
    pub start_zone_number: i32,
    /// Zones passed before the start zone (all of them can't be skipped: see the module docs).
    pub zones_passed: i32,
    /// Share of correct answers per zone asked.
    #[serde(default)]
    pub zone_scores: BTreeMap<String, f64>,
}

/// Scores `answers` (zone, correct) of questions asked zone by zone; `None` when nothing was asked.
pub fn place(answers: &[(String, bool)]) -> Option<Placement> {
    let mut order: Vec<String> = Vec::new();
    let mut tally: BTreeMap<String, (u32, u32)> = BTreeMap::new();
    for (zone, correct) in answers {
        if !order.contains(zone) {
            order.push(zone.clone());
        }
        let entry = tally.entry(zone.clone()).or_default();
        entry.1 += 1;
        if *correct {
            entry.0 += 1;
        }
    }
    let ratio = |zone: &String| {
        let (right, asked) = tally[zone];
        f64::from(right) / f64::from(asked)
    };

    let last = order.len().checked_sub(1)?;
    let start = order
        .iter()
        .position(|zone| ratio(zone) < ZONE_PASS - 1e-9)
        .unwrap_or(last);
    Some(Placement {
        start_zone_id: order[start].clone(),
        start_zone_number: start as i32 + 1,
        zones_passed: start as i32,
        zone_scores: order
            .iter()
            .map(|zone| (zone.clone(), (ratio(zone) * 1000.0).round() / 1000.0))
            .collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::peers::OutlineStop;

    fn answers(per_zone: &[(&str, &[bool])]) -> Vec<(String, bool)> {
        per_zone
            .iter()
            .flat_map(|(zone, results)| results.iter().map(|&c| (zone.to_string(), c)))
            .collect()
    }

    #[test]
    fn starts_at_the_first_zone_not_passed() {
        let placed = place(&answers(&[
            ("z1", &[true, true, true]),
            ("z2", &[true, true, false]),
            ("z3", &[true, false, false]),
            ("z4", &[true, true, true]),
        ]))
        .unwrap();

        assert_eq!(placed.start_zone_id, "z3");
        assert_eq!(placed.start_zone_number, 3);
        assert_eq!(placed.zones_passed, 2);
        assert_eq!(placed.zone_scores["z3"], 0.333);
    }

    #[test]
    fn a_beginner_starts_at_the_beginning() {
        let placed = place(&answers(&[
            ("z1", &[false, true, false]),
            ("z2", &[true, true, true]),
        ]))
        .unwrap();
        assert_eq!(
            (placed.start_zone_id.as_str(), placed.zones_passed),
            ("z1", 0)
        );
    }

    #[test]
    fn passing_everything_still_starts_in_the_last_zone() {
        let placed = place(&answers(&[("z1", &[true; 3]), ("z2", &[true; 3])])).unwrap();
        assert_eq!(
            (placed.start_zone_id.as_str(), placed.start_zone_number),
            ("z2", 2)
        );
    }

    #[test]
    fn a_zone_with_fewer_questions_is_scored_on_what_was_asked() {
        let placed = place(&answers(&[("z1", &[true]), ("z2", &[false])])).unwrap();
        assert_eq!(placed.start_zone_id, "z2");
    }

    #[test]
    fn nothing_asked_places_nowhere() {
        assert_eq!(place(&[]), None);
    }

    #[test]
    fn zones_follow_the_line_with_their_first_station() {
        let stop = |id: &str, zone: &str| OutlineStop {
            id: id.into(),
            zone_id: zone.into(),
        };
        let outline = Outline {
            stations: vec![
                stop("a", "z1"),
                stop("b", "z1"),
                stop("x1", "z1"),
                stop("c", "z2"),
                stop("x2", "z2"),
            ],
        };
        assert_eq!(
            zones(&outline),
            vec![
                ("z1".to_string(), "a".to_string()),
                ("z2".to_string(), "c".to_string())
            ]
        );
    }
}
