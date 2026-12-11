-- Read-only export for roster reconciliation. No passwords, phone numbers, user IDs, individual predictions, or admin notes.
-- Read-only public data preview for the migration. No accounts, phone numbers,
-- password hashes, private messages or private documents. Run in OLD Supabase.
SELECT jsonb_build_object(
  'season', 1405,
  'exported_at', now(),
  'teams', COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'id', id, 'name', name, 'short_name', short_name, 'city', city,
    'coach', coach, 'bio', bio, 'logo_path', logo_path, 'display_order', display_order
  ) ORDER BY display_order, id) FROM public.season_1405_teams), '[]'::jsonb),
  'matches', COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'id', id, 'home_team_id', home_team_id, 'away_team_id', away_team_id,
    'round_label', round_label, 'week_number', week_number, 'match_number', match_number,
    'match_date', match_date, 'kickoff_at', kickoff_at, 'kickoff_time', kickoff_time,
    'venue', venue, 'status', status, 'home_score', home_score, 'away_score', away_score,
    'published', published, 'predictions_locked', predictions_locked
  ) ORDER BY week_number, match_number, id) FROM public.season_1405_matches WHERE published), '[]'::jsonb),
  'public_goals', public.kaliga_1405_public_goals(),
  'roster', COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'id', id, 'name', name, 'team_id', team_id, 'active', active,
    'jersey', jersey, 'from_week', from_week, 'through_week', through_week
  ) ORDER BY id) FROM public.season_1405_players), '[]'::jsonb),
  'goal_records', COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'match_id', match_id, 'player_id', player_id, 'team_id', team_id,
    'goals', goals, 'pending', pending
  ) ORDER BY match_id, player_id) FROM public.season_1405_goal_records), '[]'::jsonb),
  'goal_meta', COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'match_id', match_id, 'excluded', excluded
  ) ORDER BY match_id) FROM public.season_1405_goal_meta), '[]'::jsonb),
  'player_sequence', (SELECT jsonb_build_object('last_value', last_value, 'is_called', is_called)
    FROM public.season_1405_player_number),
  'checks', jsonb_build_object(
    'all_matches', (SELECT count(*) FROM public.season_1405_matches),
    'members', (SELECT count(*) FROM public.kaliga_member_profiles),
    'current_predictions', (SELECT count(*) FROM public.kaliga_1405_predictions),
    'pending_predictions', (SELECT count(*) FROM public.kaliga_1405_predictions p
      JOIN public.season_1405_matches m ON m.id=p.match_id
      WHERE m.status IS DISTINCT FROM 'finished' OR m.home_score IS NULL OR m.away_score IS NULL),
    'legacy_phone_predictions', (SELECT count(*) FROM public.season_1405_predictions),
    'legacy_predictions_unclassified', (SELECT count(*) FROM public.predictions)
  )
) AS roster_and_reconciliation;
