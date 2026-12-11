//! `learner.settings-changed` v1, as the Rust services read it: every field but the user is
//! optional, and only the changed ones are set.
//!
//! Schema: `backend/contracts/events/learner/settings-changed.v1.json`.

use serde::Deserialize;
use uuid::Uuid;

#[derive(Debug, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SettingsChanged {
    pub user_id: Uuid,
    #[serde(default)]
    pub daily_goal_xp: Option<i32>,
    #[serde(default)]
    pub timezone: Option<String>,
    #[serde(default)]
    pub new_cards_per_day: Option<i32>,
    #[serde(default)]
    pub listening_exercises: Option<bool>,
    #[serde(default)]
    pub reminder_enabled: Option<bool>,
    /// `HH:mm`, local time.
    #[serde(default)]
    pub reminder_time: Option<String>,
}

impl SettingsChanged {
    pub const KIND: &str = "learner.settings-changed";
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    #[test]
    fn reads_what_learner_publishes() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../contracts/events/learner/settings-changed.v1.json"
        );
        let schema: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let validator = jsonschema::options()
            .should_validate_formats(true)
            .build(&schema)
            .unwrap();
        let user = Uuid::now_v7();
        // .NET writes the unchanged fields as null.
        let payload = json!({
            "userId": user, "dailyGoalXp": 50, "reminderEnabled": null, "reminderTime": "07:15",
            "timezone": "Asia/Ho_Chi_Minh", "newCardsPerDay": null, "uiLanguage": "de",
            "soundEffects": null, "showIpa": false, "listeningExercises": null
        });
        assert!(validator.is_valid(&payload));
        assert!(!validator.is_valid(&json!({ "userId": user, "dailyGoalXp": 40 })));

        let data: SettingsChanged = serde_json::from_value(payload).unwrap();
        assert_eq!(
            data,
            SettingsChanged {
                user_id: user,
                daily_goal_xp: Some(50),
                timezone: Some("Asia/Ho_Chi_Minh".into()),
                reminder_time: Some("07:15".into()),
                ..Default::default()
            }
        );
        // Absent fields read as unchanged too.
        let sparse: SettingsChanged =
            serde_json::from_value(json!({ "userId": user, "listeningExercises": false })).unwrap();
        assert_eq!(sparse.listening_exercises, Some(false));
        assert_eq!(sparse.timezone, None);
    }
}
