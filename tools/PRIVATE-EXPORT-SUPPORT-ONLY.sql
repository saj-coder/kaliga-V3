-- PRIVATE: contents and owner IDs are sensitive. Use only locally on maintenance/launch.html.
-- Run after source freeze. Do not send this export to chat or GitHub.
SELECT jsonb_build_object('format','kaliga-support-v1','exported_at',statement_timestamp(),
 'tickets',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]') FROM public.kaliga_support_tickets t),
 'messages',(SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.created_at,m.id),'[]') FROM public.kaliga_support_messages m)
) AS support_snapshot;
