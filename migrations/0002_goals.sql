-- Kaliga V3: multi-season scorer data foundation.
-- Additive migration; no data import, no authentication or write API.
-- Player IDs (e.g. P001) are scoped to a season. Preserve legacy IDs on import.
CREATE TABLE players (
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  id TEXT NOT NULL CHECK (length(id) >= 4 AND substr(id,1,1) = 'P' AND substr(id,2) NOT GLOB '*[^0-9]*'),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 150),
  team_id TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  jersey INTEGER CHECK (jersey IS NULL OR (typeof(jersey)='integer' AND jersey BETWEEN 0 AND 999)),
  from_week INTEGER NOT NULL DEFAULT 1 CHECK (typeof(from_week)='integer' AND from_week >= 1),
  through_week INTEGER CHECK (through_week IS NULL OR (typeof(through_week)='integer' AND through_week >= from_week)),
  PRIMARY KEY (season_id,id),
  UNIQUE (season_id,id,team_id),
  FOREIGN KEY (season_id,team_id) REFERENCES teams(season_id,id) ON DELETE RESTRICT
);
CREATE INDEX players_team_idx ON players(season_id,team_id,active);

CREATE TABLE goal_records (
  season_id INTEGER NOT NULL,
  match_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  team_id TEXT NOT NULL,
  goals INTEGER NOT NULL CHECK (typeof(goals)='integer' AND goals BETWEEN 1 AND 99),
  pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0,1)),
  PRIMARY KEY (season_id,match_id,player_id),
  FOREIGN KEY (season_id,match_id) REFERENCES matches(season_id,id) ON DELETE CASCADE,
  FOREIGN KEY (season_id,player_id,team_id) REFERENCES players(season_id,id,team_id) ON DELETE RESTRICT
);
CREATE INDEX goal_records_player_idx ON goal_records(season_id,player_id);

CREATE TABLE goal_meta (
  season_id INTEGER NOT NULL,
  match_id TEXT NOT NULL,
  excluded INTEGER NOT NULL DEFAULT 0 CHECK (excluded IN (0,1)),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  PRIMARY KEY (season_id,match_id),
  FOREIGN KEY (season_id,match_id) REFERENCES matches(season_id,id) ON DELETE CASCADE
);

-- Keep audit entries independently of the current match record. Actor ID is
-- retained as text until the authentication migration is designed.
CREATE TABLE goal_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  match_id TEXT NOT NULL,
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  changed_by TEXT,
  before_state TEXT NOT NULL CHECK (json_valid(before_state)),
  after_state TEXT NOT NULL CHECK (json_valid(after_state))
);
CREATE INDEX goal_audit_match_idx ON goal_audit(season_id,match_id,changed_at);

-- Initialize from the source sequence AND highest imported player ID during
-- data import; do not generate IDs until this counter is initialized.
CREATE TABLE player_counters (
  season_id INTEGER PRIMARY KEY REFERENCES seasons(id) ON DELETE RESTRICT,
  next_number INTEGER NOT NULL CHECK (typeof(next_number)='integer' AND next_number >= 1)
);
-- Score totals, match status, season-specific week limits, roster eligibility,
-- immutable membership, audit writes and admin authorization are to be
-- enforced by the future atomic write API; this migration exposes no writes.
