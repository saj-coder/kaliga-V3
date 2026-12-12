import {currentWeek,staticArchive} from './static-week.js';
import { auth } from './auth.js';
import { maintenance } from './maintenance.js';
// Kaliga V3 — staging public and authenticated workflow API.
import { workflow, WorkflowError } from './workflows.js';
const VERSION = '1.0.2-online-ready';
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (data, status=200) => Response.json(data, { status, headers });
const all = async (db, sql, ...params) => (await db.prepare(sql).bind(...params).all()).results;
const one = (db, sql, ...params) => db.prepare(sql).bind(...params).first();
const tables = ['account_credentials','auth_rate_buckets','api_sessions','accounts','admin_audit','admins','announcements','feedbacks','goal_audit','goal_meta','goal_records','gol_admin_team_notes','gol_audit_log','gol_players','gol_settings','gol_teams','gol_tournament_matches','gol_tournament_settings','gol_tournament_teams','kaliga_ai_knowledge','kaliga_ai_matches','kaliga_ai_requests','kaliga_ai_teams','kaliga_ai_unanswered','legacy_comments','legacy_match_results','legacy_media_images','legacy_media_posts','legacy_phone_predictions','legacy_predictions','matches','member_profiles','page_views','player_counters','players','post_media','posts','predictions','season_archive_snapshots','season_members','seasons','support_messages','support_tickets','teams','telegram_links','telegram_received'];
const views = ['prediction_points','legacy_phone_prediction_points','season_leaderboard','published_announcements','published_posts','published_post_media'];
const triggers = ['workflow_goal_insert','workflow_goal_no_update','workflow_match_goals','workflow_player_history','workflow_support_user','predictions_require_season_member_insert','predictions_require_season_member_update','season_members_keep_predictions_delete','season_members_keep_predictions_update'];
const publicRoutes = new Set(['teams','matches','goals','poll','announcements','posts']);
const teamName = name => name === 'کالما' ? 'گروه ۱۸' : name === 'اومن' ? 'چالدشت' : name;
async function initialImport(db,season=1405) {
  const row=await one(db,"SELECT payload FROM season_archive_snapshots WHERE season_id=? AND source_key='v3_initial_import'",season);
  if(!row)return null;
  const p=JSON.parse(row.payload);
  return {source_exported_at:p.source_exported_at,public_data_imported:p.public_data_imported===true,predictions_imported:p.predictions_imported===true,accounts_imported:p.accounts_imported===true,account_profiles_imported:p.account_profiles_imported===true,legacy_predictions_imported:p.legacy_predictions_imported===true,legacy_archive_static:true,media_imported:p.media_imported===true,analytics_imported:p.analytics_imported===true};
}
async function health(db) {
  const objects = await all(db,"SELECT name,type FROM sqlite_master WHERE type IN ('table','view','trigger')");
  const has = (name,type) => objects.some(o=>o.name===name && o.type===type);
  const found = {tables: tables.filter(n=>has(n,'table')).length, views:views.filter(n=>has(n,'view')).length,triggers:triggers.filter(n=>has(n,'trigger')).length};
  const sessionColumns=await all(db,'PRAGMA table_info(api_sessions)');
  const sessionRoles=sessionColumns.some(c=>c.name==='role');
  const ready = found.tables===tables.length && found.views===views.length && found.triggers===triggers.length && sessionRoles;
  const imported=ready?await initialImport(db):null;
  return json({initial_public_import:imported,static_archive:{...staticArchive,current_week:currentWeek},project:'Kaliga V3',version:VERSION,backend:'Cloudflare Workers',database:'Cloudflare D1',connection:'CONNECTED',status:ready?'ONLINE':'SCHEMA_INCOMPLETE',schema_ready:ready,session_roles_ready:sessionRoles,expected:{tables:tables.length,views:views.length,triggers:triggers.length},found},ready?200:503);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    if (path.startsWith('/api/auth/')) return auth(request,env,path);
    if (path.startsWith('/api/maintenance/')) return maintenance(request,env,path);
    if (path.startsWith('/api/admin/') || path.startsWith('/api/member/')) {
      try { return await workflow(request, env, path); } catch (e) { return e instanceof WorkflowError ? json({error:e.message},e.status) : json({error:'Service unavailable'},503); }
    }
    if (request.method !== 'GET') return json({error:'Method not allowed'},405);
    try {
      const db=env.DB;
      if (path==='/' || path==='/api/health') return await health(db);
      if(path==='/api/seasons/1405/current-week') {
        if(currentWeek===null)return json({season:1405,week:null,matches:[]});
        const [games,scorers]=await db.batch([
          db.prepare(`SELECT m.id,m.week_number,m.match_number,m.match_date,m.kickoff_time,m.status,m.home_score,m.away_score,h.name AS home_team,a.name AS away_team,coalesce(x.excluded,0) AS excluded FROM matches m JOIN seasons s ON s.id=m.season_id AND s.published=1 JOIN teams h ON h.season_id=m.season_id AND h.id=m.home_team_id JOIN teams a ON a.season_id=m.season_id AND a.id=m.away_team_id LEFT JOIN goal_meta x ON x.season_id=m.season_id AND x.match_id=m.id WHERE m.season_id=1405 AND m.published=1 AND m.week_number=? ORDER BY m.match_number`).bind(currentWeek),
          db.prepare(`SELECT g.match_id,p.name,t.name AS team,g.goals,g.pending FROM goal_records g JOIN matches m ON m.season_id=g.season_id AND m.id=g.match_id JOIN seasons s ON s.id=m.season_id AND s.published=1 JOIN players p ON p.season_id=g.season_id AND p.id=g.player_id JOIN teams t ON t.season_id=g.season_id AND t.id=g.team_id LEFT JOIN goal_meta x ON x.season_id=m.season_id AND x.match_id=m.id WHERE g.season_id=1405 AND m.week_number=? AND m.published=1 AND m.status IN ('live','finished') AND coalesce(x.excluded,0)=0 ORDER BY m.match_number,g.player_id`).bind(currentWeek)
        ]);
        const grouped=new Map();for(const g of scorers.results){if(!grouped.has(g.match_id))grouped.set(g.match_id,[]);grouped.get(g.match_id).push({name:g.name,team:g.team,goals:g.goals,pending:!!g.pending});}
        return json({season:1405,week:currentWeek,matches:games.results.map(m=>({...m,excluded:!!m.excluded,goals:grouped.get(m.id)||[]}))});
      }
      if (path==='/api/seasons') return json({seasons:await all(db,'SELECT id,label FROM seasons WHERE published=1 ORDER BY id DESC')});
      const match=path.match(/^\/api\/seasons\/([0-9]{4})\/([a-z]+)$/);
      if (!match || !publicRoutes.has(match[2])) return json({error:'Not found'},404);
      const season=Number(match[1]), resource=match[2];
      if (!await one(db,'SELECT id FROM seasons WHERE id=? AND published=1',season)) return json({error:'Season not found'},404);
      if(resource==='teams') return json({season,teams:await all(db,`SELECT t.id,t.name,t.short_name,t.city,t.coach,t.bio,t.logo_path,t.display_order FROM teams t JOIN seasons s ON s.id=t.season_id AND s.published=1 WHERE t.season_id=? ORDER BY t.display_order,t.name`,season)});
      if(resource==='matches') {
        const rows=await all(db,`SELECT m.id,m.home_team_id,m.away_team_id,m.round_label,m.kickoff_at,m.venue,m.status,m.home_score,m.away_score,m.published,m.week_number,m.match_number,m.match_date,m.kickoff_time,m.predictions_locked FROM matches m JOIN seasons s ON s.id=m.season_id AND s.published=1 WHERE m.season_id=? AND m.published=1 ORDER BY m.week_number,m.match_number,m.id`,season);
        const now=Date.now();
        return json({season,matches:rows.map(r=>({...r,published:!!r.published,predictions_locked:!!r.predictions_locked,can_predict:r.status==='scheduled'&&!r.predictions_locked&&!!r.kickoff_at&&Date.parse(r.kickoff_at)>now}))});
      }
      if(resource==='goals') {
        // Public only; preserve pending and excluded semantics of the source RPC.
        const [week,goals,matches]=await db.batch([
          db.prepare(`SELECT coalesce(max(m.week_number),0) AS week FROM matches m JOIN seasons s ON s.id=m.season_id AND s.published=1 WHERE m.season_id=? AND m.published=1 AND m.status IN ('finished','live') AND m.home_score IS NOT NULL AND m.away_score IS NOT NULL`).bind(season),
          db.prepare(`SELECT g.match_id,m.week_number AS week,g.player_id,p.name,g.team_id,t.name AS team,t.logo_path,g.goals,g.pending FROM goal_records g JOIN matches m ON m.season_id=g.season_id AND m.id=g.match_id JOIN seasons s ON s.id=m.season_id AND s.published=1 JOIN players p ON p.season_id=g.season_id AND p.id=g.player_id JOIN teams t ON t.season_id=g.season_id AND t.id=g.team_id LEFT JOIN goal_meta x ON x.season_id=g.season_id AND x.match_id=g.match_id WHERE g.season_id=? AND m.published=1 AND m.status IN ('finished','live') AND coalesce(x.excluded,0)=0 ORDER BY m.week_number,m.match_number,g.player_id`).bind(season),
          db.prepare(`SELECT m.id,m.home_score AS home,m.away_score AS away,m.home_team_id AS home_team,m.away_team_id AS away_team,coalesce(x.excluded,0) AS excluded FROM matches m JOIN seasons s ON s.id=m.season_id AND s.published=1 LEFT JOIN goal_meta x ON x.season_id=m.season_id AND x.match_id=m.id WHERE m.season_id=? AND m.published=1 AND m.status IN ('finished','live') ORDER BY m.week_number,m.match_number`).bind(season)
        ]);
        return json({season,week:week.results[0].week,goals:goals.results.map(g=>({...g,team:season===1405?teamName(g.team):g.team,pending:!!g.pending})),matches:matches.results.map(m=>({...m,excluded:!!m.excluded}))});
      }
      if(resource==='poll'){const state=await initialImport(db,season);if(state&&!state.predictions_imported)return json({season,error:'Prediction history has not been transferred',code:'PREDICTIONS_NOT_IMPORTED'},503);}
      if(resource==='poll') return json({season,poll:await all(db,`SELECT m.id AS match_id,count(p.id) AS total,count(CASE WHEN p.home_guess>p.away_guess THEN 1 END) AS home_wins,count(CASE WHEN p.home_guess=p.away_guess THEN 1 END) AS draws,count(CASE WHEN p.home_guess<p.away_guess THEN 1 END) AS away_wins FROM matches m JOIN seasons s ON s.id=m.season_id AND s.published=1 LEFT JOIN predictions p ON p.season_id=m.season_id AND p.match_id=m.id WHERE m.season_id=? AND m.published=1 GROUP BY m.id ORDER BY m.week_number,m.match_number`,season)});
      if(resource==='announcements') return json({season,announcements:await all(db,'SELECT id,title,body,pinned,created_at FROM published_announcements WHERE season_id=? ORDER BY pinned DESC,created_at DESC,id',season)});
      if(resource==='posts') {
        const [posts,media]=await db.batch([db.prepare('SELECT id,title,caption,pinned,created_at,updated_at FROM published_posts WHERE season_id=? ORDER BY pinned DESC,created_at DESC,id').bind(season),db.prepare('SELECT id,post_id,file_path,media_type,alt_text,display_order FROM published_post_media WHERE season_id=? ORDER BY display_order,id').bind(season)]);
        const grouped=new Map();for(const row of media.results){if(!grouped.has(row.post_id))grouped.set(row.post_id,[]);grouped.get(row.post_id).push(row);}
        return json({season,posts:posts.results.map(p=>({...p,media:grouped.get(p.id)||[]}))});
      }
      return json({error:'Not found'},404);
    } catch { return json({project:'Kaliga V3',error:'Service unavailable'},503); }
  }
};
