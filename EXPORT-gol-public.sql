-- Read-only. Only the already-public tournament fields. No registration information.
SELECT jsonb_build_object(
 'settings', (SELECT jsonb_build_object('published', true,'event_title',event_title,'event_date_label',event_date_label,'venue',venue) FROM public.gol_tournament_settings WHERE id=1 AND published IS TRUE),
 'teams', COALESCE((SELECT jsonb_agg(jsonb_build_object('group_code',group_code,'slot',slot,'team_name',team_name) ORDER BY group_code,slot) FROM public.gol_tournament_teams WHERE EXISTS (SELECT 1 FROM public.gol_tournament_settings WHERE id=1 AND published IS TRUE)), '[]'::jsonb),
 'matches', COALESCE((SELECT jsonb_agg(jsonb_build_object('match_no',match_no,'stage',stage,'group_code',group_code,'round_no',round_no,'match_time',match_time,'home_ref',home_ref,'away_ref',away_ref,'home_score',home_score,'away_score',away_score,'winner_side',winner_side) ORDER BY match_no) FROM public.gol_tournament_matches WHERE EXISTS (SELECT 1 FROM public.gol_tournament_settings WHERE id=1 AND published IS TRUE)), '[]'::jsonb)
) AS gol_public_snapshot;
