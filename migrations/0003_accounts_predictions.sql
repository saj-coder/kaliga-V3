-- Kaliga V3: identity registry, member profiles, admin roles and predictions.
-- Additive migration. No credentials, sessions, seeds, or production data.
-- accounts preserves source auth UUIDs; credential storage/login is a separate migration.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE member_profiles (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  username TEXT NOT NULL UNIQUE CHECK (length(username) BETWEEN 3 AND 24),
  phone TEXT NOT NULL UNIQUE CHECK (length(phone)=11 AND substr(phone,1,2)='09' AND phone NOT GLOB '*[^0-9]*'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX member_profiles_created_idx ON member_profiles(created_at DESC);
CREATE TABLE admins (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE predictions (
  id TEXT PRIMARY KEY NOT NULL,
  season_id INTEGER NOT NULL,
  match_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES member_profiles(user_id) ON DELETE RESTRICT,
  home_guess INTEGER NOT NULL CHECK (typeof(home_guess)='integer' AND home_guess BETWEEN 0 AND 60),
  away_guess INTEGER NOT NULL CHECK (typeof(away_guess)='integer' AND away_guess BETWEEN 0 AND 60),
  edits INTEGER NOT NULL DEFAULT 0 CHECK (typeof(edits)='integer' AND edits BETWEEN 0 AND 20),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (match_id,user_id),
  FOREIGN KEY (season_id,match_id) REFERENCES matches(season_id,id) ON DELETE RESTRICT
);
CREATE INDEX predictions_user_idx ON predictions(user_id,created_at DESC);
CREATE INDEX predictions_season_match_idx ON predictions(season_id,match_id);
-- Old season_1405_predictions used phone-based identity, not authenticated users.
-- Preserve separately; never infer account ownership from unverified phone matches.
CREATE TABLE legacy_phone_predictions (
  id TEXT PRIMARY KEY NOT NULL,
  season_id INTEGER NOT NULL,
  match_id TEXT NOT NULL,
  participant_name TEXT NOT NULL CHECK (length(trim(participant_name)) BETWEEN 2 AND 80),
  phone TEXT NOT NULL CHECK (length(phone)=11 AND substr(phone,1,2)='09' AND phone NOT GLOB '*[^0-9]*'),
  home_guess INTEGER NOT NULL CHECK (typeof(home_guess)='integer' AND home_guess BETWEEN 0 AND 60),
  away_guess INTEGER NOT NULL CHECK (typeof(away_guess)='integer' AND away_guess BETWEEN 0 AND 60),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(match_id,phone),
  FOREIGN KEY (season_id,match_id) REFERENCES matches(season_id,id) ON DELETE RESTRICT
);
CREATE INDEX legacy_phone_predictions_phone_idx ON legacy_phone_predictions(phone);
-- Existing admin account actions and audit history. Nullable actor/target IDs
-- deliberately retained without FK to preserve historical audit entries.
CREATE TABLE admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_user_id TEXT,
  target_user_id TEXT,
  action TEXT NOT NULL CHECK (length(action) BETWEEN 1 AND 80),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Views are internal; they do not grant any public access. Points are derived
-- from current official results, so corrections automatically change points.
CREATE VIEW prediction_points AS
SELECT p.*, m.status AS match_status, m.home_score AS official_home,
       m.away_score AS official_away,
       CASE WHEN m.status <> 'finished' OR m.home_score IS NULL OR m.away_score IS NULL THEN NULL
            WHEN m.home_score=p.home_guess AND m.away_score=p.away_guess THEN 3
            WHEN (m.home_score>m.away_score AND p.home_guess>p.away_guess)
              OR (m.home_score<m.away_score AND p.home_guess<p.away_guess)
              OR (m.home_score=m.away_score AND p.home_guess=p.away_guess) THEN 1
            ELSE 0 END AS points
FROM predictions p JOIN matches m ON m.season_id=p.season_id AND m.id=p.match_id;
CREATE VIEW legacy_phone_prediction_points AS
SELECT p.*, m.status AS match_status, m.home_score AS official_home,
       m.away_score AS official_away,
       CASE WHEN m.status <> 'finished' OR m.home_score IS NULL OR m.away_score IS NULL THEN NULL
            WHEN m.home_score=p.home_guess AND m.away_score=p.away_guess THEN 3
            WHEN (m.home_score>m.away_score AND p.home_guess>p.away_guess)
              OR (m.home_score<m.away_score AND p.home_guess<p.away_guess)
              OR (m.home_score=m.away_score AND p.home_guess=p.away_guess) THEN 1
            ELSE 0 END AS points
FROM legacy_phone_predictions p JOIN matches m ON m.season_id=p.season_id AND m.id=p.match_id;
-- API work remaining: authentication, normalized signup, admin authorization,
-- atomic prediction write (active account, published scheduled match, kickoff,
-- manual lock, 5-second cooldown and edit count), public aggregates, ranking,
-- rate limits, privacy and authorization tests. Old 1404 legacy tables are
-- separate from these and require their own archive/import mapping.
