-- Schema v29: mobile phone number on local accounts (required at invite
-- registration). SQLite applies this through the idempotent
-- ``_ensure_user_phone_schema`` helper so a replay does not fail.

ALTER TABLE users ADD COLUMN phone TEXT;

UPDATE _schema_version SET version = 29;
