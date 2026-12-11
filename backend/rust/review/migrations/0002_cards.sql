-- One flashcard per learner and word, scheduled with FSRS. Word content (lemma, IPA, translation…)
-- stays in catalog; cards only point at it.
CREATE TABLE cards (
    id             uuid PRIMARY KEY,
    user_id        uuid NOT NULL,
    course_id      text NOT NULL,
    word_id        text NOT NULL,
    source         text NOT NULL CHECK (source IN ('lesson', 'manual')),
    state          text NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'learning', 'review', 'relearning')),
    due            timestamptz NOT NULL,
    stability      double precision NOT NULL DEFAULT 0,
    difficulty     double precision NOT NULL DEFAULT 0,
    elapsed_days   bigint NOT NULL DEFAULT 0,
    scheduled_days bigint NOT NULL DEFAULT 0,
    reps           integer NOT NULL DEFAULT 0,
    lapses         integer NOT NULL DEFAULT 0,
    last_review    timestamptz,
    suspended      boolean NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL,
    -- The same word never becomes two cards (word ids carry their language: de-bahnhof).
    UNIQUE (user_id, word_id)
);
CREATE INDEX ix_cards_due ON cards (user_id, due) WHERE NOT suspended AND state <> 'new';
CREATE INDEX ix_cards_new ON cards (user_id, id) WHERE NOT suspended AND state = 'new';

-- Every rating. The id is the client's review id, so a retried rating is applied once.
CREATE TABLE review_logs (
    id             uuid PRIMARY KEY,
    card_id        uuid NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
    user_id        uuid NOT NULL,
    rating         smallint NOT NULL CHECK (rating BETWEEN 1 AND 4),
    reviewed_at    timestamptz NOT NULL,
    duration_ms    integer NOT NULL,
    state_before   text NOT NULL,
    state_after    text NOT NULL,
    scheduled_days bigint NOT NULL
);
CREATE INDEX ix_review_logs_user ON review_logs (user_id, reviewed_at);

-- New cards introduced per local day (the daily new-card limit).
CREATE TABLE daily_counters (
    user_id        uuid NOT NULL,
    local_date     date NOT NULL,
    new_introduced integer NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, local_date)
);

-- Settings that shape the queue; learner's settings (phase 6) and the browser's time zone fill them.
CREATE TABLE user_prefs (
    user_id           uuid PRIMARY KEY,
    new_per_day       integer NOT NULL DEFAULT 10,
    timezone          text NOT NULL DEFAULT 'UTC',
    desired_retention double precision NOT NULL DEFAULT 0.9
);
