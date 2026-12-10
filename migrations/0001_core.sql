-- Initial schema only. No production data, accounts or seeds.
-- UUIDs are supplied by the application or migration script.
-- Timestamp strings are normalized to UTC ISO 8601 by the application.
CREATE TABLE seasons (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
);
CREATE TABLE teams (
  id TEXT PRIMARY KEY NOT NULL,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 90),
  short_name TEXT NOT NULL DEFAULT '' CHECK (length(short_name) <= 35),
  city TEXT NOT NULL DEFAULT '' CHECK (length(city) <= 80),
  coach TEXT NOT NULL DEFAULT '' CHECK (length(coach) <= 100),
  bio TEXT NOT NULL DEFAULT '' CHECK (length(bio) <= 1200),
  logo_path TEXT,
  display_order INTEGER NOT NULL DEFAULT 100 CHECK (display_order BETWEEN 0 AND 10000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (season_id, id),
  UNIQUE (season_id, name)
);
CREATE TABLE matches (
  id TEXT PRIMARY KEY NOT NULL,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  home_team_id TEXT NOT NULL,
  away_team_id TEXT NOT NULL,
  round_label TEXT NOT NULL DEFAULT 'لیگ' CHECK (length(round_label) <= 70),
  kickoff_at TEXT,
  venue TEXT NOT NULL DEFAULT '' CHECK (length(venue) <= 150),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','finished')),
  home_score INTEGER CHECK (typeof(home_score) = 'integer' AND home_score BETWEEN 0 AND 99 OR home_score IS NULL),
  away_score INTEGER CHECK (typeof(away_score) = 'integer' AND away_score BETWEEN 0 AND 99 OR away_score IS NULL),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  week_number INTEGER CHECK (week_number IS NULL OR (typeof(week_number) = 'integer' AND week_number >= 1)),
  match_number INTEGER CHECK (match_number IS NULL OR (typeof(match_number) = 'integer' AND match_number >= 1)),
  match_date TEXT,
  kickoff_time TEXT,
  predictions_locked INTEGER NOT NULL DEFAULT 0 CHECK (predictions_locked IN (0,1)),
  CHECK (home_team_id <> away_team_id),
  CHECK (status <> 'finished' OR (home_score IS NOT NULL AND away_score IS NOT NULL)),
  FOREIGN KEY (season_id, home_team_id) REFERENCES teams(season_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (season_id, away_team_id) REFERENCES teams(season_id,id) ON DELETE RESTRICT,
  UNIQUE (season_id, id)
);
CREATE UNIQUE INDEX matches_week_slot ON matches(season_id,week_number,match_number) WHERE week_number IS NOT NULL AND match_number IS NOT NULL;
CREATE INDEX teams_display_idx ON teams(season_id,display_order,name);
CREATE INDEX matches_kickoff_idx ON matches(season_id,kickoff_at,created_at);
