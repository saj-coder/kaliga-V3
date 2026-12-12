-- READ ONLY. Source reconciliation for initial cutover only; later weeks use manual review.
-- The candidate public output masks all ten-digit usernames; review before publishing.
WITH scored AS (SELECT u.user_id,u.username,p.id,m.status,m.home_score,m.away_score,p.home_guess,p.away_guess FROM public.kaliga_member_profiles u LEFT JOIN public.kaliga_1405_predictions p ON p.user_id=u.user_id LEFT JOIN public.season_1405_matches m ON m.id=p.match_id), rows AS (
 SELECT CASE WHEN username ~ '^[0-9]{10}$' THEN 'کاربر ••••••'||right(username,4) ELSE username END username,
 count(id) predictions,count(id) FILTER(WHERE status='finished' AND home_score=home_guess AND away_score=away_guess) exact_hits,
 coalesce(sum(CASE WHEN status<>'finished' OR home_score IS NULL OR away_score IS NULL THEN 0 WHEN home_score=home_guess AND away_score=away_guess THEN 3 WHEN sign(home_score-away_score)=sign(home_guess-away_guess) THEN 1 ELSE 0 END),0) points
 FROM scored GROUP BY user_id,username)
SELECT jsonb_build_object('season',1405,'published_at',statement_timestamp(),'rows',coalesce(jsonb_agg(to_jsonb(rows) ORDER BY username),'[]')) AS leaderboard_snapshot FROM rows;
