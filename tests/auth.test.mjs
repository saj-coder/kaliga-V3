import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import {spawnSync} from 'node:child_process';import assert from 'node:assert/strict';import {createAuth} from '../src/auth.js';import worker from '../src/index.js';
const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const f of readdirSync(new URL('../migrations/',import.meta.url)).sort())sqlite.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
const DB={prepare(q){const st=sqlite.prepare(q);let p=[];return {bind(...v){p=v;return this;},async all(){return {results:st.all(...p)};},async first(){return st.get(...p)||null;}};},async batch(q){sqlite.exec('BEGIN');try{const a=[];for(const s of q)a.push(await s.all());sqlite.exec('COMMIT');return a;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const password='Kaliga-V3-TEST-only!',hash='$2y$10$PSqxjiKSZX91CdyonWfdzOhR.JfaWZio.IZsMi3y8kLNaWzDdPPKK';
// Actual crypto oracle: local Python bcrypt, NOT the production JS library or Workers runtime.
function py(action,p,h){const r=spawnSync(process.env.KALIGA_TEST_PYTHON||'python3',['-c',`import json,sys,secrets,ctypes,ctypes.util
from hmac import compare_digest
a,p,h=json.load(sys.stdin)
try:
 import bcrypt
 result=bcrypt.checkpw(p.encode(),h.encode()) if a=='compare' else bcrypt.hashpw(p.encode(),bcrypt.gensalt(rounds=10)).decode()
except ImportError:
 lib=ctypes.CDLL(ctypes.util.find_library('crypt'));lib.crypt.argtypes=[ctypes.c_char_p,ctypes.c_char_p];lib.crypt.restype=ctypes.c_char_p
 salt=h if a=='compare' else '$2b$10$'+''.join(secrets.choice('./ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') for _ in range(21))+secrets.choice('.Oeu')
 actual=lib.crypt(p.encode(),salt.encode()).decode()
 result=compare_digest(actual,h) if a=='compare' else actual
print(json.dumps(result))`],{input:JSON.stringify([action,p,h]),encoding:'utf8'});if(r.status!==0)throw Error('Python bcrypt unavailable');return JSON.parse(r.stdout);}
const auth=createAuth({compare:(p,h)=>py('compare',p,h),hash:p=>py('hash',p,'')});
let n=0;const test=async(t,fn)=>{await fn();console.log('PASS',t);n++;};
const env={DB};async function req(a,b,options={}){let headers={'CF-Connecting-IP':'192.0.2.10','Content-Type':'application/json',...(options.headers||{})};let r=await auth(new Request('https://test.invalid/api/auth/'+a,{method:options.method||'POST',headers,body:b===undefined?undefined:JSON.stringify(b)}),{...env,...options.env},'/api/auth/'+a);return {status:r.status,data:await r.json()};}
const login=(name='member',role='member',p=password)=>req('login',{username:name,role,password:p});
await test('login blocked before transfer',async()=>assert.equal((await login()).data.error,'MIGRATION_INCOMPLETE'));
const t=new Date().toISOString();sqlite.exec("UPDATE season_archive_snapshots SET payload=json_set(payload,'$.accounts_imported',json('true'),'$.predictions_imported',json('true')) WHERE source_key='v3_initial_import'; INSERT INTO accounts(id) VALUES('m'),('a'),('s'); INSERT INTO member_profiles(user_id,username,phone,status) VALUES('m','member','09111111111','active'),('s','suspended','09222222222','suspended'); INSERT INTO admins(user_id,username) VALUES('a','admin'); INSERT INTO season_members(season_id,user_id) VALUES(1405,'m'),(1405,'s');");for(const id of ['m','a','s'])sqlite.prepare('INSERT INTO account_credentials(user_id,password_hash) VALUES(?,?)').run(id,hash);
let member,admin;
await test('correct legacy bcrypt password logs in',async()=>{const r=await login();assert.equal(r.status,200,JSON.stringify(r));member=r.data.token;assert.match(member,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(r).includes(hash));});
await test('wrong password rejected',async()=>assert.equal((await login('member','member','wrong')).status,401));
await test('unknown user same error',async()=>assert.equal((await login('unknown')).data.error,'INVALID_LOGIN'));
await test('suspended user rejected',async()=>assert.equal((await login('suspended')).status,401));
await test('role cannot be forged',async()=>assert.equal((await login('member','admin')).status,401));
await test('admin login',async()=>{const r=await login('admin','admin');assert.equal(r.status,200);admin=r.data.token;});
async function api(path,token){const r=await worker.fetch(new Request('https://test.invalid'+path,{headers:{Authorization:'Bearer '+token}}),env);return r.status;}
await test('real member route accepts issued token',async()=>assert.equal(await api('/api/member/seasons/1405/summary',member),200));
await test('member denied admin route',async()=>assert.equal(await api('/api/admin/seasons',member),403));
await test('admin route accepts admin token',async()=>assert.equal(await api('/api/admin/seasons',admin),200));
await test('token only stored hashed',()=>{assert.equal(sqlite.prepare('SELECT count(*) n FROM api_sessions WHERE token_hash=?').get(member).n,0);});
await test('logout revokes token',async()=>{assert.equal((await req('logout',undefined,{headers:{Authorization:'Bearer '+member}})).status,200);assert.equal(await api('/api/member/seasons/1405/summary',member),401);});
await test('cross-origin login refused',async()=>assert.equal((await req('login',{username:'member',role:'member',password},{headers:{Origin:'https://other.invalid'}})).status,403));
await test('registration blocked by default',async()=>assert.equal((await req('register',{username:'newuser',phone:'09333333333',password})).status,403));
await test('registration, normalized Persian digits and membership',async()=>{const r=await req('register',{username:'New_۱۲',phone:'۰۹۳۳۳۳۳۳۳۳۳',password},{env:{KALIGA_ENABLE_REGISTRATION:'yes'}});assert.equal(r.status,201,JSON.stringify(r));assert.equal(sqlite.prepare("SELECT count(*) n FROM member_profiles p JOIN season_members s ON s.user_id=p.user_id WHERE p.username='new_12' AND s.season_id=1405").get().n,1);assert.equal(sqlite.prepare('SELECT count(*) n FROM season_members WHERE season_id=1404').get().n,0);});
await test('reject >72 UTF-8 byte password, not silent truncation',async()=>assert.equal((await req('register',{username:'new_2',phone:'09444444444',password:'آ'.repeat(40)},{env:{KALIGA_ENABLE_REGISTRATION:'yes'}})).status,400));
await test('bounded login attempts',async()=>{let r;for(let i=0;i<9;i++)r=await login('ratelimit','member','wrong');assert.equal(r.status,429);});
// A single source account may have both a member profile and an admin role.
await test('dual-role account cannot elevate a member token',async()=>{sqlite.exec("INSERT INTO admins(user_id,username) VALUES('m','member_admin')");const r=await login('member','member');assert.equal(r.status,200);assert.equal(await api('/api/admin/seasons',r.data.token),403);const a=await login('member_admin','admin');assert.equal(a.status,200);assert.equal(await api('/api/member/seasons/1405/summary',a.data.token),403);assert.equal(await api('/api/admin/seasons',a.data.token),200);sqlite.exec("DELETE FROM admins WHERE user_id='m'");member=r.data.token;});
const newPass='Synthetic-new-password-102!';const resetBody={current_password:password,new_password:newPass,target_user_id:'m',identity_verified:true};
await test('member cannot reset another member',async()=>{const r=await req('reset-member-password',resetBody,{headers:{Authorization:'Bearer '+member}});assert.equal(r.status,403);});
await test('admin reset requires confirmed identity',async()=>{const r=await req('reset-member-password',{...resetBody,identity_verified:false},{headers:{Authorization:'Bearer '+admin}});assert.equal(r.status,403);});
await test('wrong current admin password denied',async()=>{const r=await req('reset-member-password',{...resetBody,current_password:'wrong'},{headers:{Authorization:'Bearer '+admin}});assert.equal(r.status,403);});
await test('admin resets member, revokes old sessions, writes safe audit',async()=>{const r=await req('reset-member-password',resetBody,{headers:{Authorization:'Bearer '+admin}});assert.equal(r.status,200,JSON.stringify(r));assert.equal(await api('/api/member/seasons/1405/summary',member),401);const a=sqlite.prepare("SELECT action,note FROM admin_audit WHERE target_user_id='m' ORDER BY id DESC LIMIT 1").get();assert.equal(a.action,'member_password_reset');assert.equal(a.note,'');assert.equal((await login('member','member',password)).status,401);const fresh=await login('member','member',newPass);assert.equal(fresh.status,200);member=fresh.data.token;});
await test('member can change own password and revoke all sessions',async()=>{const r=await req('change-password',{current_password:newPass,new_password:'Synthetic-next-password!'},{headers:{Authorization:'Bearer '+member}});assert.equal(r.status,200,JSON.stringify(r));assert.equal(await api('/api/member/seasons/1405/summary',member),401);assert.equal((await login('member','member','Synthetic-next-password!')).status,200);});
await test('admin password reset cannot target an admin',async()=>{const r=await req('reset-member-password',{...resetBody,target_user_id:'a'},{headers:{Authorization:'Bearer '+admin}});assert.equal(r.status,403);});
console.log(`${n} auth tests passed (Python bcrypt oracle; Workers not tested)`);
