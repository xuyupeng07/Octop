-- Schema v26: multi-use invite quotas. ``max_uses = 0`` means unlimited and
-- ``used_count`` counts successful redemptions (an exhausted invite cannot be
-- redeemed again). SQLite applies this through the idempotent
-- ``_ensure_user_invite_usage_schema`` helper so a replay does not fail.

ALTER TABLE user_invites ADD COLUMN max_uses INTEGER NOT NULL DEFAULT 1;
ALTER TABLE user_invites ADD COLUMN used_count INTEGER NOT NULL DEFAULT 0;

UPDATE user_invites SET used_count = 1 WHERE used_at IS NOT NULL;

UPDATE _schema_version SET version = 26;
