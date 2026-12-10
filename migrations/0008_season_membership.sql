-- Explicit seasonal participation. Shared login identity does not imply participation in other seasons.
CREATE TABLE season_members (
 season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
 user_id TEXT NOT NULL REFERENCES member_profiles(user_id) ON DELETE RESTRICT,
 joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(season_id,user_id)
);
CREATE INDEX season_members_user_idx ON season_members(user_id,season_id);
-- For any existing prediction rows, preserve the known season association only.
INSERT INTO season_members(season_id,user_id,joined_at)
SELECT season_id,user_id,min(created_at) FROM predictions GROUP BY season_id,user_id;
CREATE TRIGGER predictions_require_season_member_insert BEFORE INSERT ON predictions
WHEN NOT EXISTS(SELECT 1 FROM season_members s WHERE s.season_id=NEW.season_id AND s.user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'season membership required'); END;
CREATE TRIGGER predictions_require_season_member_update BEFORE UPDATE OF season_id,user_id ON predictions
WHEN NOT EXISTS(SELECT 1 FROM season_members s WHERE s.season_id=NEW.season_id AND s.user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'season membership required'); END;
CREATE TRIGGER season_members_keep_predictions_delete BEFORE DELETE ON season_members
WHEN EXISTS(SELECT 1 FROM predictions p WHERE p.season_id=OLD.season_id AND p.user_id=OLD.user_id)
BEGIN SELECT RAISE(ABORT,'season membership has predictions'); END;
CREATE TRIGGER season_members_keep_predictions_update BEFORE UPDATE OF season_id,user_id ON season_members
WHEN (NEW.season_id<>OLD.season_id OR NEW.user_id<>OLD.user_id) AND EXISTS(SELECT 1 FROM predictions p WHERE p.season_id=OLD.season_id AND p.user_id=OLD.user_id)
BEGIN SELECT RAISE(ABORT,'season membership has predictions'); END;
-- Internal leaderboard data, not a public endpoint. Include users with no predictions.
CREATE VIEW season_leaderboard AS
SELECT sm.season_id, sm.user_id, u.username, u.status, sm.joined_at,
 count(p.id) AS predictions, count(p.points) AS evaluated,
 sum(CASE WHEN p.id IS NOT NULL AND p.points IS NULL THEN 1 ELSE 0 END) AS pending,
 sum(CASE WHEN p.points=3 THEN 1 ELSE 0 END) AS exact_hits,
 sum(CASE WHEN p.points=1 THEN 1 ELSE 0 END) AS one_point_hits,
 coalesce(sum(p.points),0) AS total_points
FROM season_members sm JOIN member_profiles u ON u.user_id=sm.user_id
LEFT JOIN prediction_points p ON p.season_id=sm.season_id AND p.user_id=sm.user_id
GROUP BY sm.season_id,sm.user_id,u.username,u.status,sm.joined_at;
-- Import all existing 1405 member profiles into season_members(1405,...), including zero-prediction accounts.
-- Do not populate 1404 memberships from 1405 accounts. Legacy datasets stay separate.
-- Worker must filter season, implement source-specific ranking/tie ordering and access checks.
