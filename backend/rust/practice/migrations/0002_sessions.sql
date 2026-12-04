-- A lesson or interchange exam being taken. The station and every question are snapshotted when
-- the session starts, so later content edits never change a running session.
CREATE TABLE sessions (
    id           uuid PRIMARY KEY,
    user_id      uuid NOT NULL,
    course_id    text NOT NULL,
    station_id   text NOT NULL,
    zone_id      text NOT NULL,
    kind         text NOT NULL CHECK (kind IN ('lesson', 'exam')),
    status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished', 'abandoned')),
    -- Catalog's station at start time: title, xp, pass mark, word ids.
    station      jsonb NOT NULL,
    -- UI language the questions were resolved in.
    language     text NOT NULL,
    total        integer NOT NULL,
    started_at   timestamptz NOT NULL,
    finished_at  timestamptz,
    correct      integer,
    xp           integer,
    passed       boolean,
    -- { id, name } of the station after this one, shown on the result screen.
    next_station jsonb
);

-- One running session per learner and station: starting again resumes it.
CREATE UNIQUE INDEX ux_sessions_active ON sessions (user_id, station_id) WHERE status = 'active';
CREATE INDEX ix_sessions_user ON sessions (user_id);

CREATE TABLE session_items (
    session_id  uuid NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    ordinal     integer NOT NULL,
    exercise_id text NOT NULL,
    -- The exercise with its (remapped) answer, as asked in this session.
    snapshot    jsonb NOT NULL,
    response    jsonb,
    correct     boolean,
    skipped     boolean NOT NULL DEFAULT false,
    answered_at timestamptz,
    PRIMARY KEY (session_id, ordinal)
);
