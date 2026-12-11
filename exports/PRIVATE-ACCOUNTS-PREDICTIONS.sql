-- PRIVATE: run only at cutover (source writes paused); download to your device.
-- SENSITIVE: contains password hashes. Never send the CSV to chat, email, or GitHub.
-- Only select locally on the authenticated maintenance page of your own Worker.
-- One read-only statement: a consistent PostgreSQL snapshot of these datasets.
WITH p AS (
 SELECT p.*, CASE WHEN m.status <> 'finished' OR m.home_score IS NULL OR m.away_score IS NULL THEN NULL
 WHEN (m.home_score,m.away_score)=(p.home_guess,p.away_guess) THEN 3
 WHEN sign(m.home_score-m.away_score)=sign(p.home_guess-p.away_guess) THEN 1 ELSE 0 END AS points
 FROM public.kaliga_1405_predictions p LEFT JOIN public.season_1405_matches m ON m.id=p.match_id
), counts AS (
 SELECT count(*) AS total,count(*) FILTER(WHERE points IS NULL) AS pending,coalesce(sum(points),0) AS points,count(distinct user_id) AS participants FROM p
)
SELECT jsonb_build_object(
 'format','kaliga-private-v2','exported_at',statement_timestamp(),
 'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'created_at',created_at) ORDER BY id),'[]') FROM auth.users),
 'credentials',(SELECT coalesce(jsonb_agg(jsonb_build_object('user_id',id,'password_hash',encrypted_password) ORDER BY id),'[]') FROM auth.users),
 'profiles',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY user_id),'[]') FROM public.kaliga_member_profiles x),
 'admins',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY user_id),'[]') FROM public.gol_admins x),
 'predictions',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id),'[]') FROM public.kaliga_1405_predictions x),
 'legacy',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id),'[]') FROM public.predictions x),
 'phone_legacy',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id),'[]') FROM public.season_1405_predictions x),
 'matches',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'status',status,'home_score',home_score,'away_score',away_score,'published',published) ORDER BY id),'[]') FROM public.season_1405_matches),
 'summary',(SELECT to_jsonb(counts) FROM counts),
 'counts',jsonb_build_object('accounts',(SELECT count(*) FROM auth.users),'credentials',(SELECT coalesce(jsonb_agg(jsonb_build_object('user_id',id,'password_hash',encrypted_password) ORDER BY id),'[]') FROM auth.users),
 'profiles',(SELECT count(*) FROM public.kaliga_member_profiles),'admins',(SELECT count(*) FROM public.gol_admins),'predictions',(SELECT count(*) FROM public.kaliga_1405_predictions),'legacy',(SELECT count(*) FROM public.predictions),'phone_legacy',(SELECT count(*) FROM public.season_1405_predictions),'matches',(SELECT count(*) FROM public.season_1405_matches))
) AS snapshot;
