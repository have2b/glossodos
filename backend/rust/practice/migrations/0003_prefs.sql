-- What practice keeps of a learner's settings (learner.settings-changed): whether lessons include
-- listening exercises. No row: the default, on.
CREATE TABLE user_prefs (
    user_id             uuid PRIMARY KEY,
    listening_exercises boolean NOT NULL DEFAULT true
);
