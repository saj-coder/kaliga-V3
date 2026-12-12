import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
const files=readdirSync(new URL('../migrations/',import.meta.url)).sort();
const seed=readFileSync(new URL('../migrations/0010_initial_1405_public.sql',import.meta.url),'utf8');
for(const f of files.filter(f=>/^(000[1-9]|0011)_/.test(f)))db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
const scalar=q=>Object.values(db.prepare(q).get())[0];
const DB={prepare(q){const stmt=db.prepare(q);let params=[];return {bind(...v){params=v;return this;},async all(){return {results:stmt.all(...params)};},async first(){return stmt.get(...params)||null;}};},async batch(q){return Promise.all(q.map(x=>x.all()));}};
let count=0;async function test(label,fn){await fn();count++;console.log('PASS',label);}
async function get(path,token){const r=await worker.fetch(new Request('https://test.invalid'+path,{headers:token?{Authorization:'Bearer '+token}:{}}),{DB});return {status:r.status,data:await r.json()};}
await test('seed succeeds with constraints',()=>{db.exec('BEGIN');db.exec(seed);db.exec('COMMIT');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);});
await test('source counts exact',()=>{for(const [t,n] of [['teams',12],['matches',66],['players',107],['goal_records',93],['goal_meta',30],['posts',3]])assert.equal(scalar('SELECT count(*) FROM '+t),n);});
await test('results, scorer totals, pending and inactive preserved',()=>{assert.equal(scalar('SELECT count(*) FROM matches WHERE status=\'finished\''),30);assert.equal(scalar('SELECT sum(home_score+away_score) FROM matches'),133);assert.equal(scalar('SELECT sum(goals) FROM goal_records'),128);assert.equal(scalar('SELECT sum(goals) FROM goal_records WHERE pending=1'),2);assert.equal(scalar('SELECT count(*) FROM players WHERE active=0'),1);assert.equal(scalar('SELECT next_number FROM player_counters'),108);});
await test('no invented accounts or predictions',()=>{for(const t of ['accounts','admins','member_profiles','season_members','predictions','legacy_predictions','post_media'])assert.equal(scalar('SELECT count(*) FROM '+t),0);assert.equal(scalar('SELECT count(*) FROM seasons WHERE id=1404'),0);});
await test('health shows real staged state',async()=>{const r=await get('/api/health');assert.equal(r.status,200);assert.equal(r.data.version,'1.0.0-static-build-preview');assert.equal(r.data.initial_public_import.public_data_imported,true);assert.equal(r.data.initial_public_import.predictions_imported,false);});
await test('public matches, teams, goals and news reflect import',async()=>{for(const [k,n] of [['matches',66],['teams',12],['goals',93],['posts',3]]){const r=await get('/api/seasons/1405/'+k);assert.equal(r.status,200);assert.equal(r.data[k].length,n);}});
await test('unmigrated poll never reports zero as real data',async()=>{const r=await get('/api/seasons/1405/poll');assert.equal(r.status,503);assert.equal(r.data.code,'PREDICTIONS_NOT_IMPORTED');});
await test('repeat import cannot overwrite a current result',()=>{db.exec("UPDATE matches SET home_score=12 WHERE id='95923247-695a-4f7a-9c77-3d4da15831d5'");db.exec('BEGIN');assert.throws(()=>db.exec(seed));db.exec('ROLLBACK');assert.equal(scalar("SELECT home_score FROM matches WHERE id='95923247-695a-4f7a-9c77-3d4da15831d5'"),12);});
await test('member prediction history is locked until actual migration',async()=>{const token='e'.repeat(64);db.exec("INSERT INTO accounts(id) VALUES('fixture-member'); INSERT INTO member_profiles(user_id,username,phone) VALUES('fixture-member','fixture','09123456789'); INSERT INTO season_members(season_id,user_id) VALUES(1405,'fixture-member');");db.prepare('INSERT INTO api_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),'fixture-member','2099-01-01T00:00:00Z');assert.equal((await get('/api/member/seasons/1405/predictions',token)).status,503);});
await test('admin-only roster remains protected',async()=>{assert.equal((await get('/api/admin/seasons/1405/players')).status,401);assert.equal((await get('/api/seasons/1405/players')).status,404);});
console.log(`${count} import tests passed`);
