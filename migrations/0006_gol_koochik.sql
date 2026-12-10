-- Additive schema only. Existing source IDs and all private file paths must be imported securely.
CREATE TABLE gol_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), registration_open INTEGER NOT NULL DEFAULT 0 CHECK(registration_open IN(0,1)), registration_deadline TEXT NOT NULL, deadline_label TEXT NOT NULL, min_age INTEGER NOT NULL CHECK(min_age BETWEEN 1 AND 99), age_reference_year INTEGER NOT NULL, age_reference_month INTEGER NOT NULL CHECK(age_reference_month BETWEEN 1 AND 12), age_reference_day INTEGER NOT NULL CHECK(age_reference_day BETWEEN 1 AND 31), team_size INTEGER NOT NULL DEFAULT 5 CHECK(team_size=5), fee_toman INTEGER NOT NULL CHECK(fee_toman>=0), bank_account TEXT NOT NULL DEFAULT '', account_holder TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE gol_teams (
 id TEXT PRIMARY KEY NOT NULL, owner_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
 team_name TEXT NOT NULL CHECK(length(team_name) BETWEEN 2 AND 60), team_key TEXT NOT NULL UNIQUE CHECK(length(team_key) BETWEEN 2 AND 80), captain_phone TEXT NOT NULL CHECK(length(captain_phone)=11 AND substr(captain_phone,1,2)='09' AND captain_phone NOT GLOB '*[^0-9]*'), status TEXT NOT NULL DEFAULT 'incomplete' CHECK(status IN('incomplete','awaiting_payment','payment_submitted','approved','needs_correction','rejected')), admin_note TEXT, payment_receipt_path TEXT, registration_report_path TEXT, payment_submitted_at TEXT, approved_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), replacement_count INTEGER NOT NULL DEFAULT 0 CHECK(typeof(replacement_count)='integer' AND replacement_count BETWEEN 0 AND 2), changes_pending_review INTEGER NOT NULL DEFAULT 0 CHECK(changes_pending_review IN(0,1))
);
CREATE INDEX gol_teams_status_idx ON gol_teams(status);
CREATE TABLE gol_players (
 id INTEGER PRIMARY KEY AUTOINCREMENT, team_id TEXT NOT NULL REFERENCES gol_teams(id) ON DELETE CASCADE, player_order INTEGER NOT NULL CHECK(typeof(player_order)='integer' AND player_order BETWEEN 1 AND 5), is_captain INTEGER NOT NULL DEFAULT 0 CHECK(is_captain IN(0,1)), full_name TEXT NOT NULL CHECK(length(full_name) BETWEEN 3 AND 100), father_name TEXT NOT NULL CHECK(length(father_name) BETWEEN 2 AND 80), national_id TEXT NOT NULL UNIQUE CHECK(length(national_id)=10 AND national_id NOT GLOB '*[^0-9]*'), birth_year INTEGER NOT NULL CHECK(birth_year BETWEEN 1300 AND 1500), birth_month INTEGER NOT NULL CHECK(birth_month BETWEEN 1 AND 12), birth_day INTEGER NOT NULL CHECK(birth_day BETWEEN 1 AND CASE WHEN birth_month<=6 THEN 31 ELSE 30 END), insurance_path TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(team_id,player_order), CHECK((player_order=1 AND is_captain=1) OR (player_order>1 AND is_captain=0))
);
CREATE TABLE gol_admin_team_notes (
 team_id TEXT PRIMARY KEY NOT NULL REFERENCES gol_teams(id) ON DELETE CASCADE, note TEXT NOT NULL DEFAULT '', updated_by TEXT REFERENCES accounts(id) ON DELETE SET NULL, updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE gol_audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, team_id TEXT REFERENCES gol_teams(id) ON DELETE SET NULL, actor_user_id TEXT REFERENCES accounts(id) ON DELETE SET NULL, actor_type TEXT NOT NULL CHECK(actor_type IN('team','admin','system')), action TEXT NOT NULL, details TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(details)), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX gol_audit_team_created_idx ON gol_audit_log(team_id,created_at DESC);
CREATE TABLE gol_tournament_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), event_title TEXT NOT NULL, event_date_label TEXT NOT NULL, venue TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0 CHECK(published IN(0,1)), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE gol_tournament_teams (
 group_code TEXT NOT NULL CHECK(group_code IN('A','B')), slot INTEGER NOT NULL CHECK(typeof(slot)='integer' AND slot BETWEEN 1 AND 5), team_name TEXT NOT NULL CHECK(length(trim(team_name)) BETWEEN 1 AND 80), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY(group_code,slot)
);
CREATE TABLE gol_tournament_matches (
 match_no INTEGER PRIMARY KEY CHECK(match_no BETWEEN 1 AND 24), stage TEXT NOT NULL CHECK(stage IN('group','semifinal','third_place','final')), group_code TEXT CHECK(group_code IN('A','B')), round_no INTEGER, home_ref TEXT NOT NULL, away_ref TEXT NOT NULL, match_time TEXT, home_score INTEGER CHECK(home_score IS NULL OR (typeof(home_score)='integer' AND home_score>=0)), away_score INTEGER CHECK(away_score IS NULL OR (typeof(away_score)='integer' AND away_score>=0)), winner_side TEXT CHECK(winner_side IN('home','away')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), CHECK((home_score IS NULL AND away_score IS NULL) OR (home_score IS NOT NULL AND away_score IS NOT NULL))
);
-- gol_admins maps to existing admins. Keep original single-tournament registration model.
-- API must implement national ID checksum, age, deadlines, ownership, private file access,
-- atomic replacement limits, team deletion, status changes, audit, and timestamp updates.
