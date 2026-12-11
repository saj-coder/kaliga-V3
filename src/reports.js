// Admin-only reports. Caller must authenticate before invoking these functions.
const dayMs=86400000;
const dateRE=/^\d{4}-\d{2}-\d{2}$/;
const dateOK=x=>typeof x==='string'&&dateRE.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
export function reportRange(params,now=Date.now()){
  const today=new Date(now+12600000).toISOString().slice(0,10);
  const to=params.get('to')??today; if(!dateOK(to))return null; const from=params.get('from')??new Date(Date.parse(to)-29*dayMs).toISOString().slice(0,10);
  if(!dateOK(from)||!dateOK(to)||from<'2023-01-01'||to>today||from>to||Date.parse(to)-Date.parse(from)>729*dayMs)return null;
  return {from,to,start:new Date(Date.parse(from)-12600000).toISOString(),end:new Date(Date.parse(to)+dayMs-12600000).toISOString()};
}
export async function analyticsReport(db,r){
  // ISO timestamps are normalized with julianday, including source timezone offsets.
  const where='julianday(created_at)>=julianday(?) AND julianday(created_at)<julianday(?)';
  const local="datetime(created_at,'+3 hours','+30 minutes')";
  const device=`CASE WHEN lower(coalesce(user_agent,'')) LIKE '%bot%' OR lower(coalesce(user_agent,'')) LIKE '%crawler%' THEN 'bot' WHEN lower(coalesce(user_agent,'')) LIKE '%ipad%' OR lower(coalesce(user_agent,'')) LIKE '%tablet%' THEN 'tablet' WHEN lower(coalesce(user_agent,'')) LIKE '%mobile%' OR lower(coalesce(user_agent,'')) LIKE '%android%' OR lower(coalesce(user_agent,'')) LIKE '%iphone%' THEN 'mobile' WHEN trim(coalesce(user_agent,''))='' THEN 'unknown' ELSE 'desktop' END`;
  // Do not return visitor IDs, user names, full user agents or referrer query strings.
  const pathExpr="substr(substr(trim(coalesce(page_path,'')),1,instr(trim(coalesce(page_path,''))||'?','?')-1),1,instr(substr(trim(coalesce(page_path,'')),1,instr(trim(coalesce(page_path,''))||'?','?')-1)||'#','#')-1)";
  const queries=[`SELECT count(*) views,count(DISTINCT nullif(trim(visitor_id),'')) visitors FROM page_views WHERE ${where}`,`SELECT date(${local}) day,count(*) views,count(DISTINCT nullif(trim(visitor_id),'')) visitors FROM page_views WHERE ${where} GROUP BY day ORDER BY day`,`SELECT substr(coalesce(nullif(${pathExpr},''),'/'),1,200) page,count(*) views FROM page_views WHERE ${where} GROUP BY page ORDER BY views DESC,page LIMIT 12`,`WITH refs AS (SELECT CASE WHEN lower(trim(referrer)) LIKE 'https://%' THEN substr(trim(referrer),9) WHEN lower(trim(referrer)) LIKE 'http://%' THEN substr(trim(referrer),8) ELSE NULL END tail,referrer FROM page_views WHERE ${where}), hosts AS (SELECT CASE WHEN tail IS NULL THEN CASE WHEN trim(coalesce(referrer,''))='' THEN 'direct' ELSE 'other' END ELSE lower(substr(tail,1,min(instr(tail||'/','/'),instr(tail||'?','?'),instr(tail||'#','#'),instr(tail||':',':'))-1)) END host FROM refs) SELECT CASE WHEN host IN ('kaliga.ir','www.kaliga.ir') THEN 'kaliga.ir' WHEN host GLOB '*[^a-z0-9.-]*' OR host='' THEN 'other' ELSE host END source,count(*) views FROM hosts GROUP BY source ORDER BY views DESC,source LIMIT 12`,`SELECT ${device} device,count(*) views FROM page_views WHERE ${where} GROUP BY device ORDER BY views DESC,device`,`SELECT cast(strftime('%H',${local}) AS INTEGER) hour,count(*) views FROM page_views WHERE ${where} GROUP BY hour ORDER BY hour`];
  const [total,daily,pages,sources,devices,hours]=(await db.batch(queries.map(q=>db.prepare(q).bind(r.start,r.end)))).map(x=>x.results);
  const dailyMap=new Map(daily.map(x=>[x.day,x]));const filled=[];for(let d=Date.parse(r.from);d<=Date.parse(r.to);d+=dayMs){const day=new Date(d).toISOString().slice(0,10);filled.push(dailyMap.get(day)??{day,views:0,visitors:0});}
  const hm=new Map(hours.map(x=>[x.hour,x.views]));
  // Remove query/fragment from page paths, too. Only allow normal site paths.
  const pm=new Map();for(const x of pages){const p=x.page.split(/[?#]/)[0];const name=/^\/[a-zA-Z0-9/_\-.]*$/.test(p)?p:'other';pm.set(name,(pm.get(name)||0)+x.views);}
  return {from:r.from,to:r.to,timezone:'Asia/Tehran',...total[0],daily:filled,pages:[...pm].map(([page,views])=>({page,views})).sort((a,b)=>b.views-a.views),sources,devices,hours:Array.from({length:24},(_,hour)=>({hour,views:hm.get(hour)||0}))};
}
export async function goalReport(db,season){
  const [players,goals]=(await db.batch([
    db.prepare(`SELECT p.id,p.name,p.team_id,t.name team,p.active,p.jersey FROM players p JOIN teams t ON t.season_id=p.season_id AND t.id=p.team_id WHERE p.season_id=? ORDER BY t.display_order,p.id`).bind(season),
    db.prepare(`SELECT g.player_id,m.week_number week,sum(g.goals) goals,sum(CASE WHEN g.pending=1 THEN g.goals ELSE 0 END) pending FROM goal_records g JOIN matches m ON m.season_id=g.season_id AND m.id=g.match_id LEFT JOIN goal_meta x ON x.season_id=g.season_id AND x.match_id=g.match_id WHERE g.season_id=? AND m.status IN ('live','finished') AND coalesce(x.excluded,0)=0 GROUP BY g.player_id,m.week_number ORDER BY m.week_number`).bind(season)
  ])).map(x=>x.results);
  return {season,players,goals};
}
