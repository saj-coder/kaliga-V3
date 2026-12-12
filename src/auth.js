// Passwords and hashes must never enter logs, responses, public assets or git.
const enc=new TextEncoder();
const hashPattern=/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/;
export const validHash=h=>typeof h==='string'&&hashPattern.test(h);
const dummy='$2y$10$PSqxjiKSZX91CdyonWfdzOhR.JfaWZio.IZsMi3y8kLNaWzDdPPKK';
const sql=(db,q,...p)=>db.prepare(q).bind(...p);
const one=(db,q,...p)=>sql(db,q,...p).first();
const out=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const digits=v=>v.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=1776?1776:1632)));
export const username=v=>typeof v==='string'?digits(v.normalize('NFKC').trim().toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک')):'';
// Admin identifiers follow the legacy gol-koochik/common.js normalization,
// separately from member usernames. Keep the original label in the database.
export const adminAlias=v=>typeof v==='string'?digits(v).trim().toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200f\u202a-\u202e]/g,' ').replace(/\s+/g,' '):'';
export const validAdminAlias=v=>typeof v==='string'&&v.length<=120&&adminAlias(v).trim().length>0&&adminAlias(v).length<=120&&!v.includes('\0');
async function adminAccount(db,name){
  const {results}=await db.prepare('SELECT user_id,username FROM admins').all();
  const matches=results.filter(a=>validAdminAlias(a.username)&&adminAlias(a.username)===name);
  // Fail closed on ambiguous aliases; never select an arbitrary manager.
  if(matches.length!==1)return null;
  return one(db,'SELECT a.user_id,c.password_hash FROM admins a JOIN account_credentials c ON c.user_id=a.user_id WHERE a.user_id=? AND a.username=?',matches[0].user_id,matches[0].username);
}
const phone=v=>typeof v==='string'?digits(v).replace(/[^0-9]/g,'').replace(/^(0098|98)(?=9\d{9}$)/,'0'):'';
// Match the existing Kaliga signup rule: Unicode letters, numbers and underscore.
export const memberName=v=>typeof v==='string'&&/^[\p{L}\p{N}_]{3,24}$/u.test(v);
const passwordOK=(p,min)=>typeof p==='string'&&p.length>=min&&enc.encode(p).length<=72&&!p.includes('\0');
async function readBody(r){if(!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||''))throw Error('body');const rd=r.body?.getReader();if(!rd)throw Error('body');let a=[],n=0;while(true){const x=await rd.read();if(x.done)break;n+=x.value.length;if(n>4096){await rd.cancel();throw Error('body');}a.push(x.value);}const b=new Uint8Array(n);let i=0;for(const c of a){b.set(c,i);i+=c.length;}return JSON.parse(new TextDecoder().decode(b));}
async function ready(db){const r=await one(db,"SELECT json_extract(payload,'$.accounts_imported') AS a,json_extract(payload,'$.predictions_imported') AS p FROM season_archive_snapshots WHERE season_id=1405 AND source_key='v3_initial_import'");return r?.a===1&&r?.p===1;}
// Fixed 10-minute windows, bounded hashed buckets. Account and network guard before bcrypt.
async function limit(db,r,action,name){const window=Math.floor(Date.now()/600000),ip=r.headers.get('CF-Connecting-IP')||'unknown';const keys=await Promise.all([digest('ip:'+ip),digest('name:'+name)]);const scopes=[['ip:'+keys[0].slice(0,3),action==='register'?6:30],['name:'+keys[1].slice(0,3),8],['global',250]];const results=await db.batch(scopes.map(([k,max])=>sql(db,`INSERT INTO auth_rate_buckets(bucket,window_id,attempts) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN window_id=excluded.window_id THEN attempts+1 ELSE 1 END,window_id=excluded.window_id WHERE window_id<>excluded.window_id OR attempts<? RETURNING attempts`,action+':'+k,window,max)));return results.every(x=>x.results.length===1);}
const productionCrypto={async compare(p,h){return (await import('bcryptjs')).default.compareSync(p,h);},async hash(p){return (await import('bcryptjs')).default.hashSync(p,10);}};
export function createAuth(passwordCrypto=productionCrypto){return async function auth(r,env,path){const db=env.DB,action=path.slice('/api/auth/'.length);if(r.headers.get('Origin')&&r.headers.get('Origin')!==new URL(r.url).origin)return out({error:'ORIGIN_DENIED'},403);try{
 if(action==='status'&&r.method==='GET')return out({ready:await ready(db),registration_enabled:await ready(db)&&env.KALIGA_ENABLE_REGISTRATION==='yes'});
 if(r.method!=='POST'||!['login','logout','register'].includes(action))return out({error:'NOT_FOUND'},404);
 if(action==='logout'){const token=r.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];if(token)await sql(db,"UPDATE api_sessions SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE token_hash=? AND revoked_at IS NULL",await digest(token)).all();return out({ok:true});}
 if(!await ready(db))return out({error:'MIGRATION_INCOMPLETE'},503);
 let b;try{b=await readBody(r);}catch{return out({error:'INVALID_INPUT'},400);}if(!b||typeof b!=='object')return out({error:'INVALID_INPUT'},400);
 const role=action==='register'?'member':b.role;const name=role==='admin'?adminAlias(b.username):username(b.username);if(!['member','admin'].includes(role)||!name||name.length>120||(role==='admin'&&!validAdminAlias(b.username))||!passwordOK(b.password,action==='register'?10:1)||(role==='member'&&!memberName(name)))return out({error:'INVALID_INPUT'},400);
 if(action==='register'&&env.KALIGA_ENABLE_REGISTRATION!=='yes')return out({error:'REGISTRATION_CLOSED'},403);
 if(!await limit(db,r,action,role+':'+name))return out({error:'TRY_LATER'},429);
 let uid;
 if(action==='register'){
   const mobile=phone(b.phone);if(!/^09\d{9}$/.test(mobile))return out({error:'INVALID_INPUT'},400);
   const s=await one(db,'SELECT id FROM seasons WHERE id=1405 AND published=1');if(!s)return out({error:'REGISTRATION_CLOSED'},403);
   uid=crypto.randomUUID();const hash=await passwordCrypto.hash(b.password);if(!validHash(hash))throw Error('hash');
   try{await db.batch([sql(db,'INSERT INTO accounts(id) VALUES(?)',uid),sql(db,'INSERT INTO member_profiles(user_id,username,phone) VALUES(?,?,?)',uid,name,mobile),sql(db,'INSERT INTO account_credentials(user_id,password_hash) VALUES(?,?)',uid,hash),sql(db,'INSERT INTO season_members(season_id,user_id) VALUES(1405,?)',uid)]);}catch{return out({error:'REGISTRATION_CONFLICT'},409);}
 }else{
   const user=role==='admin'?await adminAccount(db,name):await one(db,"SELECT p.user_id,c.password_hash FROM member_profiles p JOIN account_credentials c ON c.user_id=p.user_id WHERE p.username=? AND p.status='active'",name);
   const ok=await passwordCrypto.compare(b.password,user?.password_hash||dummy);if(!user||!ok)return out({error:'INVALID_LOGIN'},401);uid=user.user_id;
 }
 const token=hex(crypto.getRandomValues(new Uint8Array(32))),expires=new Date(Date.now()+(role==='admin'?2:12)*3600000).toISOString();
 // Revoke expired sessions, then issue opaque token; only its hash is persisted.
 await db.batch([sql(db,"DELETE FROM api_sessions WHERE user_id=? AND (revoked_at IS NOT NULL OR julianday(expires_at)<=julianday('now'))",uid),sql(db,'INSERT INTO api_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',await digest(token),uid,expires)]);
 return out({ok:true,token,expires_at:expires,role,username:name},action==='register'?201:200);
 }catch{return out({error:'AUTH_UNAVAILABLE'},503);}};}
export const auth=createAuth();
