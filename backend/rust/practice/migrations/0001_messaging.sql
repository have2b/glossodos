-- Outbox / inbox (same schema as the .NET Glossodos.Messaging tables).
CREATE TABLE outbox_messages (
    id          uuid PRIMARY KEY,
    subject     text NOT NULL,
    type        text NOT NULL,
    version     integer NOT NULL,
    payload     jsonb NOT NULL,
    traceparent text,
    created_at  timestamptz NOT NULL,
    sent_at     timestamptz,
    attempts    integer NOT NULL DEFAULT 0,
    last_error  text
);
CREATE INDEX ix_outbox_messages_unsent ON outbox_messages (created_at) WHERE sent_at IS NULL;

CREATE TABLE inbox_messages (
    event_id     uuid PRIMARY KEY,
    type         text NOT NULL,
    processed_at timestamptz NOT NULL
);
