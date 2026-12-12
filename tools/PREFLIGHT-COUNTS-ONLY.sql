-- Read-only. Run in the OLD Supabase SQL editor. Returns counts only.
-- No credentials, account names, phone numbers, messages or individual guesses.
SELECT jsonb_build_object(
 'checked_at',now(),
 'season_1405',jsonb_build_object(
  'teams',(SELECT count(*) FROM public.season_1405_teams),
  'players',(SELECT count(*) FROM public.season_1405_players),
  'matches',(SELECT count(*) FROM public.season_1405_matches WHERE published),
  'finished',(SELECT count(*) FROM public.season_1405_matches WHERE published AND status='finished'),
  'current_week',(SELECT min(week_number) FROM public.season_1405_matches WHERE published AND status<>'finished'),
  'profiles',(SELECT count(*) FROM public.kaliga_member_profiles),
  'admins',(SELECT count(*) FROM public.gol_admins),
  'predictions',(SELECT count(*) FROM public.kaliga_1405_predictions),
  'pending',(SELECT count(*) FROM public.kaliga_1405_predictions p JOIN public.season_1405_matches m ON m.id=p.match_id WHERE m.status<>'finished' OR m.home_score IS NULL OR m.away_score IS NULL),
  'points',(SELECT coalesce(sum(CASE WHEN m.status<>'finished' OR m.home_score IS NULL OR m.away_score IS NULL THEN 0 WHEN p.home_guess=m.home_score AND p.away_guess=m.away_score THEN 3 WHEN sign(p.home_guess-p.away_guess)=sign(m.home_score-m.away_score) THEN 1 ELSE 0 END),0) FROM public.kaliga_1405_predictions p JOIN public.season_1405_matches m ON m.id=p.match_id)
 ),
 'support',jsonb_build_object('tickets',(SELECT count(*) FROM public.kaliga_support_tickets),'messages',(SELECT count(*) FROM public.kaliga_support_messages),'open',(SELECT count(*) FROM public.kaliga_support_tickets WHERE status='open')),
 'public_media',jsonb_build_object('logos',(SELECT count(*) FROM public.season_1405_teams WHERE logo_path IS NOT NULL AND logo_path<>''),'media',(SELECT count(*) FROM public.season_1405_post_media m JOIN public.season_1405_posts p ON p.id=m.post_id WHERE p.published))
) AS cutover_preflight;
