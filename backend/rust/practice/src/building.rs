//! Turning catalog exercises into a session's questions.
//!
//! - Options are shuffled per session (the answer index follows), so learners can't learn
//!   positions. Articles keep der / die / das order: that order is part of the drill.
//! - A `build` word bank is shuffled too, but never left in the right order.
//! - Exams draw from the zone's pool, round-robin over skills so every skill is tested.
//!
//! Randomness is seeded from the session id: the same session always gets the same questions.

use std::collections::BTreeMap;

use rand::{SeedableRng, rngs::StdRng, seq::SliceRandom};
use uuid::Uuid;

use crate::peers::Exercise;

/// Questions an exam asks (fewer if the zone has fewer exercises), like catalog's `ExamQuestions`.
pub const EXAM_QUESTIONS: usize = 20;

pub fn rng_for(session: Uuid) -> StdRng {
    let (high, low) = session.as_u64_pair();
    StdRng::seed_from_u64(high ^ low)
}

/// Exercise kinds that need sound: left out when the learner turned listening exercises off.
pub const SOUND_KINDS: [&str; 2] = ["listen", "speak"];

/// The exercises without listening and speaking ones. A station made only of those keeps them, so
/// it can still be taken.
pub fn without_sound(exercises: Vec<Exercise>) -> Vec<Exercise> {
    let (sound, rest): (Vec<_>, Vec<_>) = exercises
        .into_iter()
        .partition(|x| SOUND_KINDS.contains(&x.kind.as_str()));
    if rest.is_empty() { sound } else { rest }
}

/// The exercises without speaking drills, for a browser that can't recognize speech. A station made
/// only of those keeps them (they can still be skipped).
pub fn without_speaking(exercises: Vec<Exercise>) -> Vec<Exercise> {
    let (speak, rest): (Vec<_>, Vec<_>) = exercises.into_iter().partition(|x| x.kind == "speak");
    if rest.is_empty() { speak } else { rest }
}

/// The exercises without `listen` ones that have no recorded clip: their sentence would have to reach
/// the browser to be spoken, which gives the answer away. A station made only of those keeps them.
pub fn audible(exercises: Vec<Exercise>) -> Vec<Exercise> {
    let (silent, rest): (Vec<_>, Vec<_>) = exercises
        .into_iter()
        .partition(|x| x.kind == "listen" && x.audio_url.is_none());
    if rest.is_empty() { silent } else { rest }
}

/// A lesson: the station's exercises in authored order, each with its options shuffled.
pub fn lesson(exercises: Vec<Exercise>, rng: &mut StdRng) -> Vec<Exercise> {
    exercises
        .into_iter()
        .map(|x| shuffle_options(x, rng))
        .collect()
}

/// An exam: up to `count` exercises from the zone's pool, taking one skill after another so the
/// mix covers every skill, then in random order.
pub fn exam(pool: Vec<Exercise>, count: usize, rng: &mut StdRng) -> Vec<Exercise> {
    let mut by_skill: BTreeMap<String, Vec<Exercise>> = BTreeMap::new();
    for x in pool {
        by_skill.entry(x.skill.clone()).or_default().push(x);
    }
    for group in by_skill.values_mut() {
        group.shuffle(rng);
    }

    let mut picked = Vec::with_capacity(count);
    let mut groups: Vec<Vec<Exercise>> = by_skill.into_values().collect();
    while picked.len() < count && groups.iter().any(|g| !g.is_empty()) {
        for group in &mut groups {
            if picked.len() == count {
                break;
            }
            if let Some(x) = group.pop() {
                picked.push(x);
            }
        }
    }
    picked.shuffle(rng);
    picked
        .into_iter()
        .map(|x| shuffle_options(x, rng))
        .collect()
}

fn shuffle_options(mut x: Exercise, rng: &mut StdRng) -> Exercise {
    match x.kind.as_str() {
        "article" => x,
        "build" => {
            let answer = x.answer.tokens.clone().unwrap_or_default();
            x.options.shuffle(rng);
            // Never hand out the answer itself: rotate until the order differs (impossible only
            // when every word is the same, e.g. a one-word bank).
            for _ in 1..x.options.len() {
                if x.options != answer {
                    break;
                }
                x.options.rotate_left(1);
            }
            x
        }
        _ => {
            let Some(right) = x.answer.index else {
                return x;
            };
            let mut order: Vec<usize> = (0..x.options.len()).collect();
            order.shuffle(rng);
            x.options = order.iter().map(|&i| x.options[i].clone()).collect();
            x.answer.index = order.iter().position(|&i| i == right);
            x
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::peers::ExerciseAnswer;

    fn exercise(id: &str, kind: &str, skill: &str) -> Exercise {
        Exercise {
            id: id.into(),
            station_id: "s".into(),
            kind: kind.into(),
            skill: skill.into(),
            instruction: "i".into(),
            text: None,
            hint: None,
            options: vec!["a".into(), "b".into(), "c".into(), "d".into()],
            answer: ExerciseAnswer {
                index: Some(2),
                tokens: None,
            },
            note: None,
            zone_id: None,
            audio_url: None,
        }
    }

    #[test]
    fn speaking_is_left_out_without_speech_recognition() {
        let kinds = |list: Vec<Exercise>| list.into_iter().map(|x| x.kind).collect::<Vec<_>>();
        let mixed = vec![
            exercise("a", "speak", "speaking"),
            exercise("b", "listen", "listening"),
        ];
        assert_eq!(kinds(without_speaking(mixed)), ["listen"]);
        let only = vec![exercise("a", "speak", "speaking")];
        assert_eq!(kinds(without_speaking(only)), ["speak"]);
    }

    #[test]
    fn listening_without_a_clip_is_left_out() {
        let kinds = |list: Vec<Exercise>| list.into_iter().map(|x| x.kind).collect::<Vec<_>>();
        let mut heard = exercise("x2", "listen", "listening");
        heard.audio_url = Some("https://audio.example/a1b2.mp3".into());
        let mixed = vec![
            exercise("x1", "choice", "reading"),
            heard,
            exercise("x3", "listen", "listening"),
        ];
        assert_eq!(kinds(audible(mixed)), ["choice", "listen"]);

        let only = vec![exercise("x1", "listen", "listening")];
        assert_eq!(kinds(audible(only)), ["listen"]);
    }

    #[test]
    fn without_sound_leaves_out_listening_and_speaking() {
        let kinds = |list: Vec<Exercise>| list.into_iter().map(|x| x.kind).collect::<Vec<_>>();
        let mixed = vec![
            exercise("a", "choice", "reading"),
            exercise("b", "listen", "listening"),
            exercise("c", "speak", "speaking"),
            exercise("d", "gap", "writing"),
        ];
        assert_eq!(kinds(without_sound(mixed)), ["choice", "gap"]);

        // A station made only of listening exercises keeps them rather than having none.
        let only = vec![
            exercise("a", "listen", "listening"),
            exercise("b", "listen", "listening"),
        ];
        assert_eq!(kinds(without_sound(only)), ["listen", "listen"]);
    }

    #[test]
    fn shuffled_options_keep_the_right_answer() {
        for seed in 0..20 {
            let mut rng = StdRng::seed_from_u64(seed);
            let x = lesson(vec![exercise("x", "choice", "reading")], &mut rng).remove(0);
            assert_eq!(x.options[x.answer.index.unwrap()], "c");
            let mut sorted = x.options.clone();
            sorted.sort();
            assert_eq!(sorted, ["a", "b", "c", "d"]);
        }
    }

    #[test]
    fn options_are_actually_shuffled_sometimes() {
        let moved = (0..20).any(|seed| {
            let mut rng = StdRng::seed_from_u64(seed);
            lesson(vec![exercise("x", "gap", "writing")], &mut rng)[0]
                .answer
                .index
                != Some(2)
        });
        assert!(moved);
    }

    #[test]
    fn articles_keep_their_order() {
        let mut x = exercise("x", "article", "writing");
        x.options = vec!["der".into(), "die".into(), "das".into()];
        let mut rng = StdRng::seed_from_u64(1);
        let out = lesson(vec![x], &mut rng).remove(0);
        assert_eq!(out.options, ["der", "die", "das"]);
        assert_eq!(out.answer.index, Some(2));
    }

    #[test]
    fn a_word_bank_is_never_the_answer() {
        let mut x = exercise("x", "build", "writing");
        x.options = vec!["Guten".into(), "Morgen".into()];
        x.answer = ExerciseAnswer {
            index: None,
            tokens: Some(vec!["Guten".into(), "Morgen".into()]),
        };
        for seed in 0..20 {
            let mut rng = StdRng::seed_from_u64(seed);
            let out = lesson(vec![x.clone()], &mut rng).remove(0);
            assert_eq!(out.options, ["Morgen", "Guten"]);
        }
    }

    #[test]
    fn lessons_keep_authored_order() {
        let xs = (1..=5)
            .map(|i| exercise(&format!("x{i}"), "choice", "reading"))
            .collect();
        let ids: Vec<_> = lesson(xs, &mut StdRng::seed_from_u64(3))
            .into_iter()
            .map(|x| x.id)
            .collect();
        assert_eq!(ids, ["x1", "x2", "x3", "x4", "x5"]);
    }

    #[test]
    fn exams_cover_every_skill_and_stop_at_the_count() {
        let mut pool = Vec::new();
        for i in 0..20 {
            pool.push(exercise(&format!("w{i}"), "gap", "writing"));
        }
        for i in 0..4 {
            pool.push(exercise(&format!("l{i}"), "listen", "listening"));
        }
        for i in 0..6 {
            pool.push(exercise(&format!("r{i}"), "choice", "reading"));
        }
        let picked = exam(pool, EXAM_QUESTIONS, &mut StdRng::seed_from_u64(7));
        assert_eq!(picked.len(), 20);
        let count = |skill: &str| picked.iter().filter(|x| x.skill == skill).count();
        assert_eq!(count("listening"), 4);
        assert_eq!(count("reading"), 6);
        assert_eq!(count("writing"), 10);
        let mut ids: Vec<_> = picked.iter().map(|x| &x.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), 20, "no exercise twice");
    }

    #[test]
    fn small_pools_give_every_exercise() {
        let pool = (0..3)
            .map(|i| exercise(&format!("x{i}"), "choice", "reading"))
            .collect();
        assert_eq!(
            exam(pool, EXAM_QUESTIONS, &mut StdRng::seed_from_u64(0)).len(),
            3
        );
    }

    #[test]
    fn the_same_session_gets_the_same_questions() {
        let id = Uuid::now_v7();
        let pool: Vec<_> = (0..30)
            .map(|i| {
                exercise(
                    &format!("x{i}"),
                    "choice",
                    if i % 2 == 0 { "reading" } else { "writing" },
                )
            })
            .collect();
        let a = exam(pool.clone(), 20, &mut rng_for(id));
        let b = exam(pool, 20, &mut rng_for(id));
        assert_eq!(a, b);
    }
}
