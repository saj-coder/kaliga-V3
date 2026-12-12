-- READ ONLY. After source freeze, export this SINGLE cell as CSV or JSON.
-- Public fields only; no phone, user ID, credentials, private notes or individual predictions.
SELECT jsonb_build_object('season',1405,'export_info',jsonb_build_object('season',1405,'exported_at',statement_timestamp()),
 'teams',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]') FROM (SELECT id,name,short_name,city,coach,bio,logo_path,display_order,created_at FROM public.season_1405_teams) t),
 'matches',(SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.week_number,m.match_number),'[]') FROM (SELECT id,home_team_id,away_team_id,round_label,kickoff_at,venue,status,home_score,away_score,published,created_at,week_number,match_number,match_date,kickoff_time,predictions_locked FROM public.season_1405_matches WHERE published) m),
 'players',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]') FROM public.season_1405_players p),
 'goals',(SELECT coalesce(jsonb_agg(to_jsonb(g) ORDER BY g.match_id,g.player_id),'[]') FROM public.season_1405_goal_records g JOIN public.season_1405_matches m ON m.id=g.match_id WHERE m.published),
 'goal_meta',(SELECT coalesce(jsonb_agg(jsonb_build_object('match_id',g.match_id,'excluded',g.excluded) ORDER BY g.match_id),'[]') FROM public.season_1405_goal_meta g JOIN public.season_1405_matches m ON m.id=g.match_id WHERE m.published),
 'polls',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.match_id),'[]') FROM (SELECT m.id match_id,count(p.id) total,count(p.id) FILTER(WHERE p.home_guess>p.away_guess) home_wins,count(p.id) FILTER(WHERE p.home_guess=p.away_guess) draws,count(p.id) FILTER(WHERE p.home_guess<p.away_guess) away_wins FROM public.season_1405_matches m LEFT JOIN public.kaliga_1405_predictions p ON p.match_id=m.id WHERE m.published AND m.status='finished' GROUP BY m.id) p),
 'posts',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]') FROM (SELECT id,title,caption,published,pinned,created_at,updated_at FROM public.season_1405_posts WHERE published) p),
 'announcements',(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.id),'[]') FROM (SELECT id,title,body,published,pinned,created_at FROM public.season_1405_announcements WHERE published) a),
 'media',(SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.id),'[]') FROM (SELECT m.id,m.post_id,m.file_path,m.media_type,m.alt_text,m.display_order,m.created_at FROM public.season_1405_post_media m JOIN public.season_1405_posts p ON p.id=m.post_id WHERE p.published) m)
) AS snapshot;
