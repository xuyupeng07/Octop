-- Schema v29: mobile phone number on local accounts (required at invite
-- registration).

ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;

UPDATE _schema_version SET version = 29;
