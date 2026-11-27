-- Schema v28: per-agent chat welcome greeting (开场白), the opening line shown
-- above the title line on the empty chat screen. SQLite applies this through
-- the idempotent ``_ensure_agent_profile_columns`` helper so a replay does not
-- fail on an already-added column.

ALTER TABLE agents ADD COLUMN greeting TEXT;

UPDATE _schema_version SET version = 28;
