-- Schema v28: per-agent chat welcome greeting (开场白), the opening line shown
-- above the title line on the empty chat screen.

ALTER TABLE agents ADD COLUMN IF NOT EXISTS greeting TEXT;

UPDATE _schema_version SET version = 28;
