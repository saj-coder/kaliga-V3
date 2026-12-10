-- Additive only. Preserve legacy datasets separately; do not infer identity or season.
CREATE TABLE kaliga_ai_knowledge (
 id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, category TEXT NOT NULL DEFAULT 'عمومی', title TEXT NOT NULL, content TEXT NOT NULL, keywords TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(keywords) AND json_type(keywords)='array'), enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN(0,1)), sort_order INTEGER NOT NULL DEFAULT 100, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE kaliga_ai_teams (season INTEGER NOT NULL, team_id INTEGER NOT NULL, name TEXT NOT NULL, short_name TEXT, roster_text TEXT, PRIMARY KEY(season,team_id));
CREATE TABLE kaliga_ai_matches (season INTEGER NOT NULL, match_id INTEGER NOT NULL, week INTEGER NOT NULL, home_team_id INTEGER NOT NULL, away_team_id INTEGER NOT NULL, date_jalali TEXT NOT NULL, kickoff_time TEXT, stadium TEXT, base_status TEXT, base_home_score INTEGER, base_away_score INTEGER, PRIMARY KEY(season,match_id));
CREATE TABLE kaliga_ai_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, fingerprint_hash TEXT NOT NULL, answered INTEGER NOT NULL DEFAULT 0 CHECK(answered IN(0,1)), model TEXT, input_tokens INTEGER, output_tokens INTEGER, error_code TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX kaliga_ai_requests_fingerprint_time_idx ON kaliga_ai_requests(fingerprint_hash,created_at DESC);
CREATE TABLE kaliga_ai_unanswered (id INTEGER PRIMARY KEY AUTOINCREMENT, question_hash TEXT NOT NULL UNIQUE, question TEXT NOT NULL, ask_count INTEGER NOT NULL DEFAULT 1, resolved INTEGER NOT NULL DEFAULT 0 CHECK(resolved IN(0,1)), first_asked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), last_asked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE page_views (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), visitor_id TEXT, username TEXT, page_path TEXT, referrer TEXT, user_agent TEXT);
CREATE INDEX page_views_created_at_idx ON page_views(created_at DESC);
CREATE INDEX page_views_visitor_id_idx ON page_views(visitor_id);
CREATE TABLE feedbacks (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), username TEXT, body TEXT NOT NULL);
CREATE TABLE legacy_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, match_id INTEGER NOT NULL, username TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE legacy_match_results (id INTEGER PRIMARY KEY AUTOINCREMENT, match_id INTEGER NOT NULL UNIQUE, home_score INTEGER NOT NULL, away_score INTEGER NOT NULL, status TEXT DEFAULT 'finished', home_scorers TEXT, away_scorers TEXT, yellow_cards TEXT, red_cards TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE legacy_predictions (id INTEGER PRIMARY KEY AUTOINCREMENT, match_id INTEGER NOT NULL, username TEXT, home_score INTEGER NOT NULL, away_score INTEGER NOT NULL, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), device_id TEXT, phone TEXT);
CREATE INDEX legacy_predictions_match_device ON legacy_predictions(match_id,device_id);
CREATE UNIQUE INDEX legacy_predictions_unique_device ON legacy_predictions(match_id,device_id) WHERE device_id IS NOT NULL;
-- Historical aggregate snapshots, never converted into fictitious individual predictions.
CREATE TABLE season_archive_snapshots (season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT, source_key TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(season_id,source_key));
-- AI provider, rate limits, privacy, Tehran-local analytics and archiving mapping are API/import tasks.
