-- Read-only historical aggregates. No usernames, visitor IDs, raw URLs, or IP addresses returned.
-- Keep this export with the admin; it is not raw page-view data for re-insertion.
WITH base AS (
  SELECT (created_at AT TIME ZONE 'Asia/Tehran')::date AS day,
         EXTRACT(hour FROM created_at AT TIME ZONE 'Asia/Tehran')::int AS hour,
         CASE WHEN split_part(split_part(page_path,'?',1),'#',1) IN ('/','/1405/','/1404/','/gol-koochik/','/1405/account/','/1405/current/','/1405','/1404','/gol-koochik') THEN split_part(split_part(page_path,'?',1),'#',1) ELSE 'other' END AS page,
         CASE WHEN user_agent ~* '(bot|crawler|spider)' THEN 'bot' WHEN user_agent ~* '(ipad|tablet|kindle|silk)' THEN 'tablet' WHEN user_agent ~* '(mobi|android|iphone|ipod)' THEN 'mobile' WHEN coalesce(user_agent,'')='' THEN 'unknown' ELSE 'desktop' END AS device,
         CASE WHEN coalesce(referrer,'')='' THEN 'direct' WHEN referrer ~* '^https?://([^/?#]+\.)?kaliga\.ir([/?#:]|$)' THEN 'kaliga.ir' WHEN referrer ~* '^https?://([^/?#]+\.)?google\.[a-z.]+([/?#:]|$)' THEN 'google' WHEN referrer ~* '^https?://(t\.me|telegram\.me)([/?#:]|$)' THEN 'telegram' WHEN referrer ~* '^https?://([^/?#]+\.)?instagram\.com([/?#:]|$)' THEN 'instagram' ELSE 'other' END AS source
  FROM public.page_views WHERE created_at IS NOT NULL
)
SELECT day, hour, page, device, source, COUNT(*) AS views
FROM base GROUP BY day,hour,page,device,source
ORDER BY day,hour,page,device,source;
