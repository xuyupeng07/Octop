-- Schema v27: admin conversation audit lists and filters threads by last activity.

CREATE INDEX IF NOT EXISTS idx_threads_last_active ON threads(last_active);
CREATE INDEX IF NOT EXISTS idx_threads_user_last_active ON threads(user_id, last_active);

UPDATE _schema_version SET version = 27;
