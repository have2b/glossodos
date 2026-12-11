-- Placement tests: a session across every zone of a course whose score picks where the learner
-- starts. Its station_id is `<course>:placement`, a station no catalog course has.
ALTER TABLE sessions DROP CONSTRAINT sessions_kind_check;
ALTER TABLE sessions ADD CONSTRAINT sessions_kind_check CHECK (kind IN ('lesson', 'exam', 'placement'));

-- A finished placement's outcome: { startZoneId, startZoneNumber, zonesPassed }.
ALTER TABLE sessions ADD COLUMN placement jsonb;
