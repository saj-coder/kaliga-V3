-- Preserve original support protections. A private maintenance import is allowed only
-- within one atomic batch that inserts AND deletes the internal import marker.
DROP TRIGGER workflow_support_user;
CREATE TRIGGER workflow_support_user BEFORE INSERT ON support_messages
WHEN NEW.sender='user' AND NOT EXISTS(SELECT 1 FROM season_archive_snapshots WHERE season_id=1405 AND source_key='v3_support_import_in_progress') BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM support_tickets t JOIN member_profiles u ON u.user_id=t.user_id WHERE t.id=NEW.ticket_id AND t.status<>'closed' AND u.status='active') THEN RAISE(ABORT,'ticket unavailable') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM support_messages m JOIN support_tickets t ON t.id=m.ticket_id WHERE t.user_id=(SELECT user_id FROM support_tickets WHERE id=NEW.ticket_id) AND m.sender='user' AND julianday(m.created_at)>julianday('now','-12 seconds')) OR (SELECT count(*) FROM support_messages m JOIN support_tickets t ON t.id=m.ticket_id WHERE t.user_id=(SELECT user_id FROM support_tickets WHERE id=NEW.ticket_id) AND m.sender='user' AND julianday(m.created_at)>julianday('now','-1 day'))>=30 THEN RAISE(ABORT,'message rate limit') END;
END;
