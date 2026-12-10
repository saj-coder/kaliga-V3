-- Additive workflow guards; no data or credentials seeded.
CREATE TABLE api_sessions (
 token_hash TEXT PRIMARY KEY NOT NULL CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL,
 revoked_at TEXT,
 created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX api_sessions_user_idx ON api_sessions(user_id);
ALTER TABLE matches ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE goal_audit ADD COLUMN operation_id TEXT;
CREATE UNIQUE INDEX goal_audit_operation_idx ON goal_audit(operation_id) WHERE operation_id IS NOT NULL;
CREATE TRIGGER workflow_goal_insert BEFORE INSERT ON goal_records BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM matches m JOIN players p ON p.season_id=NEW.season_id AND p.id=NEW.player_id AND p.team_id=NEW.team_id WHERE m.season_id=NEW.season_id AND m.id=NEW.match_id AND NEW.team_id IN(m.home_team_id,m.away_team_id) AND m.status<>'scheduled' AND m.week_number>=p.from_week AND (p.through_week IS NULL OR m.week_number<=p.through_week) AND NOT EXISTS(SELECT 1 FROM goal_meta x WHERE x.season_id=m.season_id AND x.match_id=m.id AND x.excluded=1) AND NEW.goals+coalesce((SELECT sum(g.goals) FROM goal_records g WHERE g.season_id=m.season_id AND g.match_id=m.id AND g.team_id=NEW.team_id),0)<=coalesce(CASE WHEN m.home_team_id=NEW.team_id THEN m.home_score ELSE m.away_score END,0)) THEN RAISE(ABORT,'invalid scorer or total') END;
END;
CREATE TRIGGER workflow_goal_no_update BEFORE UPDATE ON goal_records BEGIN SELECT RAISE(ABORT,'replace scorer records atomically'); END;
CREATE TRIGGER workflow_match_goals BEFORE UPDATE OF home_team_id,away_team_id,home_score,away_score,status,week_number ON matches BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM goal_records g JOIN players p ON p.season_id=g.season_id AND p.id=g.player_id WHERE g.season_id=OLD.season_id AND g.match_id=OLD.id AND (g.team_id NOT IN(NEW.home_team_id,NEW.away_team_id) OR NEW.status='scheduled' OR NEW.week_number IS NULL OR NEW.week_number<p.from_week OR (p.through_week IS NOT NULL AND NEW.week_number>p.through_week))) OR coalesce((SELECT sum(goals) FROM goal_records WHERE season_id=OLD.season_id AND match_id=OLD.id AND team_id=NEW.home_team_id),0)>coalesce(NEW.home_score,0) OR coalesce((SELECT sum(goals) FROM goal_records WHERE season_id=OLD.season_id AND match_id=OLD.id AND team_id=NEW.away_team_id),0)>coalesce(NEW.away_score,0) THEN RAISE(ABORT,'existing scorers conflict with match') END;
END;
CREATE TRIGGER workflow_player_history BEFORE UPDATE OF team_id,from_week,through_week ON players BEGIN
 SELECT CASE WHEN OLD.team_id<>NEW.team_id OR EXISTS(SELECT 1 FROM goal_records g JOIN matches m ON m.season_id=g.season_id AND m.id=g.match_id WHERE g.season_id=OLD.season_id AND g.player_id=OLD.id AND (m.week_number<NEW.from_week OR (NEW.through_week IS NOT NULL AND m.week_number>NEW.through_week))) THEN RAISE(ABORT,'player history conflict') END;
END;
CREATE TRIGGER workflow_support_user BEFORE INSERT ON support_messages WHEN NEW.sender='user' BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM support_tickets t JOIN member_profiles u ON u.user_id=t.user_id WHERE t.id=NEW.ticket_id AND t.status<>'closed' AND u.status='active') THEN RAISE(ABORT,'ticket unavailable') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM support_messages m JOIN support_tickets t ON t.id=m.ticket_id WHERE t.user_id=(SELECT user_id FROM support_tickets WHERE id=NEW.ticket_id) AND m.sender='user' AND julianday(m.created_at)>julianday('now','-12 seconds')) OR (SELECT count(*) FROM support_messages m JOIN support_tickets t ON t.id=m.ticket_id WHERE t.user_id=(SELECT user_id FROM support_tickets WHERE id=NEW.ticket_id) AND m.sender='user' AND julianday(m.created_at)>julianday('now','-1 day'))>=30 THEN RAISE(ABORT,'message rate limit') END;
END;
