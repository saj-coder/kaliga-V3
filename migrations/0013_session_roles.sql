-- Existing sessions were not bound to the role used at login. Invalidate them.
ALTER TABLE api_sessions ADD COLUMN role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin'));
UPDATE api_sessions SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE revoked_at IS NULL;
