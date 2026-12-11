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
  'public_goals', public.kaliga_1405_public_goals()
) AS public_snapshot;
