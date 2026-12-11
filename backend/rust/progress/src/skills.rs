//! Skill scores: an exponentially weighted average of the share of right answers per skill, 0-100,
//! so recent lessons count more than old ones.

pub const SKILLS: [&str; 4] = ["listening", "reading", "speaking", "writing"];

/// Weight of the newest session.
const ALPHA: f64 = 0.3;

/// The score after a session with `share` (0-1) right answers in that skill.
pub fn update(previous: Option<f64>, share: f64) -> f64 {
    let sample = share.clamp(0.0, 1.0) * 100.0;
    match previous {
        None => sample,
        Some(p) => p * (1.0 - ALPHA) + sample * ALPHA,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_first_session_sets_the_score() {
        assert_eq!(update(None, 0.8), 80.0);
    }

    #[test]
    fn later_sessions_move_it_part_of_the_way() {
        let s = update(Some(80.0), 0.0);
        assert!((s - 56.0).abs() < 1e-9, "{s}");
        assert_eq!(update(Some(50.0), 2.0), 65.0, "shares are clamped to 1");
    }
}
