// QA-only gate. No production credentials, KV, maintenance, or source database.
const enc=new TextEncoder();
const q=(db,s,...p)=>db.prepare(s).bind(...p);
const out=(data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra}});
const hex=x=>Array.from(new Uint8Array(x),n=>n.toString(16).padStart(2,'0')).join('');
const keyOK=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{32,128}$/.test(k);
async function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const [x,y]=await Promise.all([a,b].map(s=>crypto.subtle.digest('SHA-256',enc.encode(s))));let d=0;const p=new Uint8Array(x),r=new Uint8Array(y);for(let i=0;i<32;i++)d|=p[i]^r[i];return d===0;}
async function signature(key,value){const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode('kaliga-qa-v1:'+value)));}
export async function makeCookie(key,clock=Date.now()){const end=Math.floor(clock/1000)+7200;const value=end+'.'+hex(crypto.getRandomValues(new Uint8Array(16)));return value+'.'+await signature(key,value);}
export async function cookieOK(key,value,clock=Date.now()){if(!keyOK(key)||typeof value!=='string'||!/^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(value))return false;const [end,nonce,sig]=value.split('.');const t=Math.floor(clock/1000);return +end>t&&+end<=t+7200&&await equal(sig,await signature(key,end+'.'+nonce));}
async function smallJSON(r){const rd=r.body?.getReader();if(!rd||r.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw Error('BODY');const chunks=[];let n=0;while(true){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>2048){await rd.cancel();throw Error('SIZE');}chunks.push(value);}const buf=new Uint8Array(n);let i=0;for(const c of chunks){buf.set(c,i);i+=c.length;}return JSON.parse(new TextDecoder().decode(buf));}
const marker="SELECT payload FROM season_archive_snapshots WHERE season_id=1405 AND source_key='qa_fixture_v1'";
const initial="SELECT payload FROM season_archive_snapshots WHERE season_id=1405 AND source_key='v3_initial_import'";
const empty=['accounts','admins','member_profiles','predictions','api_sessions','support_tickets','support_messages','account_credentials'].map(t=>`NOT EXISTS(SELECT 1 FROM ${t})`).join(' AND ');
export async function setup(db,password,hashPassword){
 if(typeof password!=='string'||!/^QA-[a-f0-9]{32}$/.test(password))return out({error:'QA_PASSWORD_FORMAT'},400);
 if(await db.prepare(marker).first())return out({error:'QA_ALREADY_INITIALIZED'},409);
 const source=await db.prepare(initial).first();if(!source)return out({error:'QA_MIGRATIONS_REQUIRED'},409);const p=JSON.parse(source.payload);if(p.accounts_imported||p.predictions_imported||p.public_data_imported!==true)return out({error:'QA_UNSAFE_DATABASE'},409);
 const safe=await db.prepare(`SELECT CASE WHEN ${empty} THEN 1 ELSE 0 END AS ok`).first();if(safe?.ok!==1)return out({error:'QA_DATABASE_NOT_EMPTY'},409);
 const {results:matches}=await db.prepare("SELECT id,week_number FROM matches WHERE season_id=1405 AND published=1 AND status='scheduled' AND NOT EXISTS(SELECT 1 FROM goal_records g WHERE g.match_id=matches.id AND g.season_id=1405) ORDER BY week_number,match_number LIMIT 2").all();if(matches.length!==2)return out({error:'QA_MATCHES_MISSING'},409);
 const [open,closed]=matches,uid=crypto.randomUUID(),hash=await hashPassword(password);if(!/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(hash))return out({error:'QA_HASH'},503);
 // The guard is atomic, even if setup is submitted concurrently. Production flags are never touched outside this isolated DB.
 const data={open_id:open.id,closed_id:closed.id,week:open.week_number,admin:'qa_manager'};
 const future=new Date(Date.now()+7*86400000).toISOString(),past=new Date(Date.now()-86400000).toISOString();
 try{await db.batch([
 q(db,`INSERT INTO season_archive_snapshots(season_id,source_key,payload) SELECT 1405,'qa_fixture_v1',CASE WHEN ${empty} AND EXISTS(SELECT 1 FROM season_archive_snapshots WHERE season_id=1405 AND source_key='v3_initial_import' AND json_extract(payload,'$.accounts_imported')=0 AND json_extract(payload,'$.predictions_imported')=0) THEN ? ELSE NULL END`,JSON.stringify(data)),
 q(db,'INSERT INTO accounts(id) VALUES(?)',uid),q(db,'INSERT INTO admins(user_id,username) VALUES(?,?)',uid,data.admin),q(db,'INSERT INTO account_credentials(user_id,password_hash) VALUES(?,?)',uid,hash),
 q(db,"UPDATE matches SET kickoff_at=?,predictions_locked=0 WHERE season_id=1405 AND id=?",future,open.id),q(db,"UPDATE matches SET kickoff_at=?,predictions_locked=0 WHERE season_id=1405 AND id=?",past,closed.id),
 db.prepare("UPDATE season_archive_snapshots SET payload=json_set(payload,'$.accounts_imported',json('true'),'$.predictions_imported',json('true'),'$.qa_synthetic_only',json('true')) WHERE season_id=1405 AND source_key='v3_initial_import'")]);}catch{return out({error:'QA_SETUP_CONFLICT'},409);}
 return out({ok:true,...data},201);
}
export function createQA(worker,hashPassword){return {async fetch(r,env,ctx){
 const u=new URL(r.url),path=u.pathname,key=env.KALIGA_QA_KEY;
 if(env.KALIGA_QA_ONLY!=='yes'||!/^kaliga-v3-qa\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname)||!env.DB||env.KALIGA_FILES||!keyOK(key))return out({error:'QA_DISABLED'},404);
 if(r.headers.get('Origin')&&r.headers.get('Origin')!==u.origin)return out({error:'QA_ORIGIN'},403);
 if(path==='/api/qa/unlock'&&r.method==='POST'){
  let body;try{body=await smallJSON(r);}catch{return out({error:'QA_INPUT'},400);}
  if(!keyOK(body?.key)||!await equal(body.key,key))return out({error:'QA_DENIED'},401);
  return out({ok:true},200,{'Set-Cookie':'__Host-kaligaqa='+await makeCookie(key)+'; Path=/; Max-Age=7200; Secure; HttpOnly; SameSite=Strict'});
 }
 const cookie=r.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-kaligaqa=([^;]+)/)?.[1];
 if(!await cookieOK(key,cookie))return out({error:'QA_LOCKED'},401);
 if(path==='/api/qa/lock'&&r.method==='POST')return out({ok:true},200,{'Set-Cookie':'__Host-kaligaqa=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict'});
 if(path==='/api/qa/setup'&&r.method==='POST'){let b;try{b=await smallJSON(r);}catch{return out({error:'QA_INPUT'},400);}return setup(env.DB,b?.password,hashPassword);}
 if(path==='/api/qa/status'&&r.method==='GET'){const row=await env.DB.prepare(marker).first();return out({qa:true,initialized:!!row,fixture:row?JSON.parse(row.payload):null});}
 // Only the normal application endpoints are available; no migration, Telegram, analytics collection or KV probes.
 if(!/^\/api\/(?:auth\/|member\/|admin\/|seasons\/|health$|extras$)/.test(path))return out({error:'QA_ROUTE_DISABLED'},404);
 if(!await env.DB.prepare(marker).first()&&path!=='/api/health')return out({error:'QA_SETUP_REQUIRED'},503);
 return worker.fetch(r,{DB:env.DB,KALIGA_ENABLE_REGISTRATION:'yes',KALIGA_ANALYTICS_ENABLED:'0'},ctx);
}};}
