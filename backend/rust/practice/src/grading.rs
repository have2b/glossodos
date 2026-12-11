//! Server-side grading. The client never sees an answer before it has sent its own.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::peers::Exercise;

/// What the learner sent: the chosen option, or for `build` the indexes of the word-bank tokens in
/// the order they were placed.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(untagged)]
pub enum Response {
    Choice { choice: usize },
    Tokens { tokens: Vec<usize> },
}

#[derive(Debug, thiserror::Error, PartialEq)]
pub enum GradeError {
    #[error("this question takes {expected}")]
    WrongShape { expected: &'static str },
    #[error("option {0} doesn't exist")]
    NoSuchOption(usize),
    #[error("token {0} is used twice")]
    TokenTwice(usize),
}

/// Is `response` right for `exercise`?
pub fn grade(exercise: &Exercise, response: &Response) -> Result<bool, GradeError> {
    let options = &exercise.options;
    match (exercise.kind.as_str(), response) {
        ("build", Response::Tokens { tokens }) => {
            let mut used = vec![false; options.len()];
            let mut words = Vec::with_capacity(tokens.len());
            for &t in tokens {
                let slot = used.get_mut(t).ok_or(GradeError::NoSuchOption(t))?;
                if *slot {
                    return Err(GradeError::TokenTwice(t));
                }
                *slot = true;
                words.push(options[t].as_str());
            }
            let expected = exercise.answer.tokens.as_deref().unwrap_or_default();
            Ok(normalize(&join_tokens(&words)) == normalize(&join_tokens(expected)))
        }
        ("build", _) => Err(GradeError::WrongShape { expected: "tokens" }),
        (_, Response::Choice { choice }) => {
            if *choice >= options.len() {
                return Err(GradeError::NoSuchOption(*choice));
            }
            Ok(exercise.answer.index == Some(*choice))
        }
        (_, _) => Err(GradeError::WrongShape { expected: "choice" }),
    }
}

/// The right answer as text: the right option, or the built sentence.
pub fn correct_answer(exercise: &Exercise) -> String {
    match (&exercise.answer.index, &exercise.answer.tokens) {
        (_, Some(tokens)) => join_tokens(tokens),
        (Some(i), None) => exercise.options.get(*i).cloned().unwrap_or_default(),
        (None, None) => String::new(),
    }
}

/// Words joined with spaces, without a space before closing punctuation or after an opening quote:
/// `["Wann", "fährt", "der", "Zug", "ab", "?"]` → `Wann fährt der Zug ab?`.
pub fn join_tokens<S: AsRef<str>>(tokens: &[S]) -> String {
    let mut out = String::new();
    for token in tokens {
        let token = token.as_ref().trim();
        if token.is_empty() {
            continue;
        }
        let glue_left = token.starts_with(['.', ',', '!', '?', ';', ':', '“', '»', ')', '…']);
        let after_opening = out.ends_with(['„', '«', '(', '¿', '¡']);
        if !out.is_empty() && !glue_left && !after_opening {
            out.push(' ');
        }
        out.push_str(token);
    }
    out
}

/// Case of the first letter and runs of spaces don't make an answer wrong.
fn normalize(sentence: &str) -> String {
    let collapsed = sentence.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = collapsed.chars();
    match chars.next() {
        Some(first) => first.to_lowercase().chain(chars).collect(),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::peers::ExerciseAnswer;

    fn choice(kind: &str, options: &[&str], index: usize) -> Exercise {
        Exercise {
            id: "x".into(),
            station_id: "s".into(),
            kind: kind.into(),
            skill: "reading".into(),
            instruction: "Pick".into(),
            text: None,
            hint: None,
            options: options.iter().map(|s| (*s).to_owned()).collect(),
            answer: ExerciseAnswer {
                index: Some(index),
                tokens: None,
            },
            note: None,
            zone_id: None,
            audio_url: None,
        }
    }

    fn build(bank: &[&str], answer: &[&str]) -> Exercise {
        Exercise {
            kind: "build".into(),
            answer: ExerciseAnswer {
                index: None,
                tokens: Some(answer.iter().map(|s| (*s).to_owned()).collect()),
            },
            ..choice("build", bank, 0)
        }
    }

    #[test]
    fn choice_compares_the_index() {
        let x = choice("gap", &["möchte", "möchten", "mag"], 0);
        assert_eq!(grade(&x, &Response::Choice { choice: 0 }), Ok(true));
        assert_eq!(grade(&x, &Response::Choice { choice: 2 }), Ok(false));
        assert_eq!(correct_answer(&x), "möchte");
    }

    #[test]
    fn choice_rejects_bad_input() {
        let x = choice("article", &["der", "die", "das"], 2);
        assert_eq!(
            grade(&x, &Response::Choice { choice: 3 }),
            Err(GradeError::NoSuchOption(3))
        );
        assert_eq!(
            grade(&x, &Response::Tokens { tokens: vec![0] }),
            Err(GradeError::WrongShape { expected: "choice" })
        );
    }

    #[test]
    fn build_compares_the_sentence() {
        let x = build(
            &["fährt", "der", "Wann", "ab", "Zug", "?"],
            &["Wann", "fährt", "der", "Zug", "ab", "?"],
        );
        assert_eq!(
            grade(
                &x,
                &Response::Tokens {
                    tokens: vec![2, 0, 1, 4, 3, 5]
                }
            ),
            Ok(true)
        );
        assert_eq!(
            grade(
                &x,
                &Response::Tokens {
                    tokens: vec![2, 1, 0, 4, 3, 5]
                }
            ),
            Ok(false)
        );
        // Missing words are wrong, not an error.
        assert_eq!(
            grade(&x, &Response::Tokens { tokens: vec![2, 0] }),
            Ok(false)
        );
        assert_eq!(correct_answer(&x), "Wann fährt der Zug ab?");
    }

    #[test]
    fn build_accepts_the_same_word_from_another_slot() {
        // "die" twice in the bank: either slot may be used first.
        let x = build(
            &["die", "Katze", "sieht", "die", "Maus"],
            &["die", "Katze", "sieht", "die", "Maus"],
        );
        assert_eq!(
            grade(
                &x,
                &Response::Tokens {
                    tokens: vec![3, 1, 2, 0, 4]
                }
            ),
            Ok(true)
        );
    }

    #[test]
    fn build_ignores_the_case_of_the_first_word() {
        let x = build(&["guten", "Morgen", "!"], &["Guten", "Morgen", "!"]);
        assert_eq!(
            grade(
                &x,
                &Response::Tokens {
                    tokens: vec![0, 1, 2]
                }
            ),
            Ok(true)
        );
    }

    #[test]
    fn build_rejects_bad_input() {
        let x = build(&["a", "b"], &["a", "b"]);
        assert_eq!(
            grade(&x, &Response::Tokens { tokens: vec![0, 0] }),
            Err(GradeError::TokenTwice(0))
        );
        assert_eq!(
            grade(&x, &Response::Tokens { tokens: vec![5] }),
            Err(GradeError::NoSuchOption(5))
        );
        assert_eq!(
            grade(&x, &Response::Choice { choice: 0 }),
            Err(GradeError::WrongShape { expected: "tokens" })
        );
    }

    #[test]
    fn joins_punctuation_and_quotes() {
        assert_eq!(join_tokens(&["Hallo", ",", "Anna", "!"]), "Hallo, Anna!");
        assert_eq!(
            join_tokens(&["Er", "sagt", "„", "ja", "“", "."]),
            "Er sagt „ja“."
        );
    }

    #[test]
    fn responses_parse_from_json() {
        assert_eq!(
            serde_json::from_str::<Response>(r#"{"choice":1}"#).unwrap(),
            Response::Choice { choice: 1 }
        );
        assert_eq!(
            serde_json::from_str::<Response>(r#"{"tokens":[1,0]}"#).unwrap(),
            Response::Tokens { tokens: vec![1, 0] }
        );
    }
}
