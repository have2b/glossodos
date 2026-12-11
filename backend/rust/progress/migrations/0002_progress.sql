-- XP, time, accuracy, streaks and skills, all bucketed by the learner's local date.

-- One row per event that earned XP; source_event_id makes a redelivered event count once.
CREATE TABLE xp_ledger (
    id              uuid PRIMARY KEY,
    user_id         uuid NOT NULL,
    course_id       text NOT NULL,
    source          text NOT NULL CHECK (source IN ('lesson', 'exam', 'review', 'bonus')),
    source_event_id uuid NOT NULL UNIQUE,
    xp              integer NOT NULL,
    occurred_at     timestamptz NOT NULL,
    local_date      date NOT NULL
);
CREATE INDEX ix_xp_ledger_user ON xp_ledger (user_id, local_date);

CREATE TABLE daily_activity (
    user_id      uuid NOT NULL,
    local_date   date NOT NULL,
    xp           integer NOT NULL DEFAULT 0,
    seconds      integer NOT NULL DEFAULT 0,
    answers      integer NOT NULL DEFAULT 0,
    correct      integer NOT NULL DEFAULT 0,
    lessons      integer NOT NULL DEFAULT 0,
    reviews      integer NOT NULL DEFAULT 0,
    -- Set when the day's XP first reached the goal (progress.daily-goal-reached is sent once).
    goal_reached boolean NOT NULL DEFAULT false,
    PRIMARY KEY (user_id, local_date)
);

-- `current` as of last_active_date; reads treat it as 0 once a whole day has been missed.
CREATE TABLE streaks (
    user_id          uuid PRIMARY KEY,
    current          integer NOT NULL,
    best             integer NOT NULL,
    last_active_date date NOT NULL
);

-- Exponentially weighted average of the share of right answers, 0-100.
CREATE TABLE skill_scores (
    user_id   uuid NOT NULL,
    course_id text NOT NULL,
    skill     text NOT NULL CHECK (skill IN ('listening', 'reading', 'speaking', 'writing')),
    score     double precision NOT NULL,
    samples   integer NOT NULL,
    PRIMARY KEY (user_id, course_id, skill)
);

CREATE TABLE course_time (
    user_id   uuid NOT NULL,
    course_id text NOT NULL,
    seconds   bigint NOT NULL,
    PRIMARY KEY (user_id, course_id)
);

-- Learner's settings (phase 6) and the browser's time zone.
CREATE TABLE user_prefs (
    user_id       uuid PRIMARY KEY,
    timezone      text NOT NULL DEFAULT 'UTC',
    daily_goal_xp integer NOT NULL DEFAULT 30
);
