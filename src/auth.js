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
// Password reset is an authenticated administrative action, not self-service identity recovery.
async function changePassword(db,r,b,action,passwordCrypto){
 const token=r.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!token)return out({error:'INVALID_SESSION'},401);
 const tokenHash=await digest(token),reset=action==='reset-member-password';
 if(!passwordOK(b.current_password,1)||!passwordOK(b.new_password,10)||b.current_password===b.new_password)return out({error:'INVALID_INPUT'},400);
 const session=await one(db,`SELECT s.user_id,s.role,c.password_hash FROM api_sessions s JOIN account_credentials c ON c.user_id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND julianday(s.expires_at)>julianday('now') AND ((s.role='admin' AND EXISTS(SELECT 1 FROM admins a WHERE a.user_id=s.user_id)) OR (s.role='member' AND EXISTS(SELECT 1 FROM member_profiles p WHERE p.user_id=s.user_id AND p.status='active')))`,tokenHash);
 if(!session)return out({error:'INVALID_SESSION'},401);
 if(reset&&(session.role!=='admin'||b.identity_verified!==true))return out({error:'RESET_NOT_ALLOWED'},403);
 if(!await limit(db,r,action,session.user_id))return out({error:'TRY_LATER'},429);
 if(!await passwordCrypto.compare(b.current_password,session.password_hash))return out({error:'CURRENT_PASSWORD_INVALID'},403);
 let target=session.user_id,old=session.password_hash;
 if(reset){if(typeof b.target_user_id!=='string'||b.target_user_id.length>100||!b.target_user_id)return out({error:'INVALID_INPUT'},400);
 const row=await one(db,`SELECT c.user_id,c.password_hash FROM account_credentials c JOIN member_profiles p ON p.user_id=c.user_id WHERE c.user_id=? AND p.status='active' AND NOT EXISTS(SELECT 1 FROM admins a WHERE a.user_id=c.user_id)`,b.target_user_id);
 if(!row)return out({error:'RESET_NOT_ALLOWED'},403);target=row.user_id;old=row.password_hash;}
 const hash=await passwordCrypto.hash(b.new_password);if(!validHash(hash))throw Error('hash');
 // The NOT NULL audit action acts as a transactional compare-and-swap guard.
 // No plaintext, credential hash, or token is recorded in the audit.
 try{await db.batch([
 sql(db,`INSERT INTO admin_audit(admin_user_id,target_user_id,action,note) VALUES(?,?,CASE WHEN EXISTS(SELECT 1 FROM api_sessions s JOIN account_credentials c ON c.user_id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND julianday(s.expires_at)>julianday('now') AND c.password_hash=? AND ((s.role='admin' AND EXISTS(SELECT 1 FROM admins a WHERE a.user_id=s.user_id)) OR (s.role='member' AND EXISTS(SELECT 1 FROM member_profiles p WHERE p.user_id=s.user_id AND p.status='active')))) AND EXISTS(SELECT 1 FROM account_credentials WHERE user_id=? AND password_hash=?) AND (?=0 OR EXISTS(SELECT 1 FROM member_profiles p WHERE p.user_id=? AND p.status='active' AND NOT EXISTS(SELECT 1 FROM admins a WHERE a.user_id=p.user_id))) THEN ? ELSE NULL END,'')`,session.user_id,target,tokenHash,session.password_hash,target,old,+reset,target,reset?'member_password_reset':'password_change'),
 sql(db,"UPDATE account_credentials SET password_hash=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND password_hash=?",hash,target,old),
 sql(db,"UPDATE api_sessions SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=? AND revoked_at IS NULL",target)
 ]);}catch{return out({error:'PASSWORD_CHANGE_CONFLICT'},409);}
 return out({ok:true,sessions_revoked:true});
}
export function createAuth(passwordCrypto=productionCrypto){return async function auth(r,env,path){const db=env.DB,action=path.slice('/api/auth/'.length);if(r.headers.get('Origin')&&r.headers.get('Origin')!==new URL(r.url).origin)return out({error:'ORIGIN_DENIED'},403);try{
 if(action==='status'&&r.method==='GET')return out({ready:await ready(db),registration_enabled:await ready(db)&&env.KALIGA_ENABLE_REGISTRATION==='yes'});
 if(r.method!=='POST'||!['login','logout','register','change-password','reset-member-password'].includes(action))return out({error:'NOT_FOUND'},404);
 if(action==='logout'){const token=r.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];if(token)await sql(db,"UPDATE api_sessions SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE token_hash=? AND revoked_at IS NULL",await digest(token)).all();return out({ok:true});}
 if(!await ready(db))return out({error:'MIGRATION_INCOMPLETE'},503);
 let b;try{b=await readBody(r);}catch{return out({error:'INVALID_INPUT'},400);}if(!b||typeof b!=='object')return out({error:'INVALID_INPUT'},400);
 if(action==='change-password'||action==='reset-member-password')return await changePassword(db,r,b,action,passwordCrypto);
 const role=action==='register'?'member':b.role;const name=role==='admin'?adminAlias(b.username):username(b.username);if(!['member','admin'].includes(role)||!name||name.length>120||(role==='admin'&&!validAdminAlias(b.username))||!passwordOK(b.password,action==='register'?10:1)||(role==='member'&&!memberName(name)))return out({error:'INVALID_INPUT'},400);
 if(action==='register'&&env.KALIGA_ENABLE_REGISTRATION!=='yes')return out({error:'REGISTRATION_CLOSED'},403);
 if(!await limit(db,r,action,role+':'+name))return out({error:'TRY_LATER'},429);
 let uid,verifiedHash;
 if(action==='register'){
   const mobile=phone(b.phone);if(!/^09\d{9}$/.test(mobile))return out({error:'INVALID_INPUT'},400);
   const s=await one(db,'SELECT id FROM seasons WHERE id=1405 AND published=1');if(!s)return out({error:'REGISTRATION_CLOSED'},403);
   uid=crypto.randomUUID();const hash=await passwordCrypto.hash(b.password);if(!validHash(hash))throw Error('hash');verifiedHash=hash;
   try{await db.batch([sql(db,'INSERT INTO accounts(id) VALUES(?)',uid),sql(db,'INSERT INTO member_profiles(user_id,username,phone) VALUES(?,?,?)',uid,name,mobile),sql(db,'INSERT INTO account_credentials(user_id,password_hash) VALUES(?,?)',uid,hash),sql(db,'INSERT INTO season_members(season_id,user_id) VALUES(1405,?)',uid)]);}catch{return out({error:'REGISTRATION_CONFLICT'},409);}
 }else{
   const user=role==='admin'?await adminAccount(db,name):await one(db,"SELECT p.user_id,c.password_hash FROM member_profiles p JOIN account_credentials c ON c.user_id=p.user_id WHERE p.username=? AND p.status='active'",name);
   const ok=await passwordCrypto.compare(b.password,user?.password_hash||dummy);if(!user||!ok)return out({error:'INVALID_LOGIN'},401);uid=user.user_id;verifiedHash=user.password_hash;
 }
 const token=hex(crypto.getRandomValues(new Uint8Array(32))),expires=new Date(Date.now()+(role==='admin'?2:12)*3600000).toISOString();
 // Revoke expired sessions, then issue opaque token; only its hash is persisted.
 const issued=await db.batch([sql(db,"DELETE FROM api_sessions WHERE user_id=? AND (revoked_at IS NOT NULL OR julianday(expires_at)<=julianday('now'))",uid),sql(db,`INSERT INTO api_sessions(token_hash,user_id,expires_at,role) SELECT ?,c.user_id,?,? FROM account_credentials c WHERE c.user_id=? AND c.password_hash=? AND ((?='admin' AND EXISTS(SELECT 1 FROM admins a WHERE a.user_id=c.user_id)) OR (?='member' AND EXISTS(SELECT 1 FROM member_profiles p WHERE p.user_id=c.user_id AND p.status='active'))) RETURNING token_hash`,await digest(token),expires,role,uid,verifiedHash,role,role)]);if(issued[1].results.length!==1)return out({error:'LOGIN_CHANGED'},409);
 return out({ok:true,token,expires_at:expires,role,username:name},action==='register'?201:200);
 }catch{return out({error:'AUTH_UNAVAILABLE'},503);}};}
export const auth=createAuth();
