import { DatabaseSync } from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from '../src/index.js';
const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
const migrationDirs=[new URL('../migrations/',import.meta.url)];
for(const dir of migrationDirs)for(const f of readdirSync(dir).filter(x=>/^(000[1-9]|0011|0013)_/.test(x)).sort())sqlite.exec(readFileSync(new URL(f,dir),'utf8'));
// Local D1 adapter: same SQL + atomic batch, not an actual workerd integration test.
const DB={prepare(sql){const st=sqlite.prepare(sql);let params=[];const args=()=>/\?\d+/.test(sql)?[Object.fromEntries(params.map((v,i)=>['?'+(i+1),v]))]:params;return {bind(...p){params=p;return this;},async all(){return {results:st.all(...args())};},async first(){return st.get(...args())||null;}};},async batch(q){sqlite.exec('BEGIN');try{const r=[];for(const s of q)r.push(await s.all());sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const tokens={admin:'a'.repeat(64),member:'b'.repeat(64),other:'c'.repeat(64),expired:'d'.repeat(64)};
const api=async(path,method='GET',who=null,b)=>{const headers={};if(who)headers.authorization='Bearer '+tokens[who];if(b!==undefined)headers['content-type']='application/json';const r=await worker.fetch(new Request('https://test.invalid'+path,{method,headers,body:b===undefined?undefined:JSON.stringify(b)}),{DB});return {status:r.status,data:await r.json()};};
let n=0;async function test(name,fn){await fn();console.log('PASS',name);n++;}const status=async(p,m,w,b,code=200)=>{const r=await api(p,m,w,b);assert.equal(r.status,code,JSON.stringify(r));return r.data;};
const base='/api/admin/seasons/1405',mem='/api/member/seasons/1405';
await test('health 46 tables',async()=>{const r=await status('/api/health');assert.equal(r.schema_ready,true);assert.equal(r.found.tables,46);});
sqlite.exec(`INSERT INTO seasons VALUES(1404,'old',1),(1405,'current',1);INSERT INTO teams(id,season_id,name) VALUES('a',1405,'Alpha'),('b',1405,'Beta'),('c',1404,'Old Alpha'),('d',1404,'Old Beta');INSERT INTO accounts(id) VALUES('admin'),('member'),('other');INSERT INTO admins(user_id,username) VALUES('admin','admin');INSERT INTO member_profiles(user_id,username,phone) VALUES('member','member','09111111111'),('other','other','09222222222');INSERT INTO season_members(season_id,user_id) VALUES(1405,'member'),(1404,'other');INSERT INTO player_counters VALUES(1405,108);INSERT INTO players(season_id,id,name,team_id) VALUES(1405,'P001','Player','a'),(1404,'P001','Old Player','c');INSERT INTO matches(id,season_id,home_team_id,away_team_id,status,published,week_number,match_number,kickoff_at) VALUES('future',1405,'a','b','scheduled',1,2,1,'2099-01-01T00:00:00Z'),('old',1404,'c','d','scheduled',1,1,1,'2099-01-01T00:00:00Z');`);
for(const [k,v] of Object.entries(tokens))sqlite.prepare('INSERT INTO api_sessions(token_hash,user_id,expires_at,role) VALUES(?,?,?,?)').run(createHash('sha256').update(v).digest('hex'),k==='expired'?'admin':k,k==='expired'?'2000-01-01T00:00:00Z':'2099-01-01T00:00:00Z',k==='admin'||k==='expired'?'admin':'member');
sqlite.exec(`INSERT INTO page_views(created_at,visitor_id,username,page_path,referrer,user_agent) VALUES
('2026-01-01T20:29:59Z','v1','secret-user','/1405/?token=secret','https://example.org/private?q=secret','Mobile'),
('2026-01-01T20:30:00Z','v1','secret-user','/1405/?token=secret','https://example.org/other','Mobile'),
('2026-01-02T00:00:00Z','v2',NULL,'/1404/','https://kaliga.ir/', 'Desktop'),
('2026-01-02T20:30:00Z','v2',NULL,'/1404/',NULL,'Desktop');`);
const path='/api/admin/analytics?from=2026-01-02&to=2026-01-02';
await test('report requires admin session',async()=>{await status(path,'GET',null,undefined,401);await status(path,'GET','member',undefined,403);});
await test('invalid date range rejected',async()=>{for(const q of ['from=2026-02-30&to=2026-03-01','to=invalid','from=2023-01-01&to=2026-01-02','from=2026-01-03&to=2026-01-02'])await status('/api/admin/analytics?'+q,'GET','admin',undefined,400);});
await test('Tehran date boundaries and distinct ids',async()=>{const r=await status(path,'GET','admin');assert.equal(r.views,2);assert.equal(r.visitors,2);assert.equal(r.daily[0].views,2);assert.equal(r.hours.length,24);assert.equal(r.hours[0].views,1);assert.equal(r.hours[3].views,1);assert.ok(r.sources.some(x=>x.source==='example.org'));assert.ok(!JSON.stringify(r).includes('secret'));});
await test('missing days filled',async()=>{const r=await status('/api/admin/analytics?from=2026-01-02&to=2026-01-04','GET','admin');assert.deepEqual(r.daily.map(x=>x.views),[2,1,0]);});
await test('goal report protects roster and stays in season',async()=>{await status(base+'/goal_report','GET','member',undefined,403);const r=await status(base+'/goal_report','GET','admin');assert.equal(r.players.length,1);assert.equal(r.players[0].name,'Player');assert.equal(r.goals.length,0);});
sqlite.exec("UPDATE matches SET status='finished',home_score=2,away_score=0 WHERE id='future';INSERT INTO goal_records(season_id,match_id,player_id,team_id,goals,pending) VALUES(1405,'future','P001','a',2,1);");
await test('goal report sums pending and excludes marked match',async()=>{let r=await status(base+'/goal_report','GET','admin');assert.equal(r.goals[0].goals,2);assert.equal(r.goals[0].pending,2);sqlite.exec("INSERT INTO goal_meta(season_id,match_id,excluded) VALUES(1405,'future',1)");r=await status(base+'/goal_report','GET','admin');assert.equal(r.goals.length,0);});
console.log(`${n} report tests passed`);
