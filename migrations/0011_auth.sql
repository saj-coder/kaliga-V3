-- Additive: no real credentials seeded. Existing imports are untouched.
CREATE TABLE account_credentials (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 password_hash TEXT NOT NULL CHECK(length(password_hash)=60 AND substr(password_hash,1,7) IN ('$2a$10$','$2b$10$','$2y$10$')),
 updated_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Bounded buckets, no plain IP or username stored in this table.
CREATE TABLE auth_rate_buckets (
 bucket TEXT PRIMARY KEY NOT NULL,
 window_id INTEGER NOT NULL,
 attempts INTEGER NOT NULL CHECK(attempts>0)
);
