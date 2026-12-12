import {validHash,username,memberName,adminAlias,validAdminAlias} from './auth.js';
// Sensitive snapshot. Never log rows or credentials. Staging/commit gated independently of normal login.
const lists=['accounts','profiles','admins','predictions','legacy','phone_legacy','matches'];
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(x);
const stamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&/T/.test(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const str=(x,a,b)=>typeof x==='string'&&x.trim().length>=a&&x.length<=b;
const fail=code=>{throw Object.assign(new Error(code),{code});};
const check=(b,code)=>{if(!b)fail(code);};
const cols={accounts:['id','created_at'],profiles:['user_id','username','phone','status','created_at'],admins:['user_id','username','created_at'],predictions:['id','match_id','user_id','home_guess','away_guess','edits','created_at','updated_at'],legacy:['id','match_id','username','home_score','away_score','created_at','device_id','phone'],phone_legacy:['id','match_id','participant_name','phone','home_guess','away_guess','created_at'],matches:['id','status','home_score','away_score','published']};
function exactFields(x,fields){return x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));}
function unique(rows,key){return new Set(rows.map(key)).size===rows.length;}
export function validateSnapshot(s){
  const v2=s?.format==='kaliga-private-v2';
  check(exactFields(s,['format','exported_at',...lists,'summary','counts',...(v2?['credentials']:[])])&&(v2||s.format==='kaliga-private-v1')&&stamp(s.exported_at),'INVALID_FORMAT');
  check(exactFields(s.counts,lists)&&exactFields(s.summary,['total','pending','points','participants']),'INVALID_COUNTS');
  for(const k of lists){check(Array.isArray(s[k])&&s[k].length<=2500&&s.counts[k]===s[k].length&&s[k].every(x=>exactFields(x,cols[k])), 'INVALID_ROWS_'+k);check(unique(s[k],x=>x.id??x.user_id),'DUPLICATE_'+k);}
  check(s.accounts.every(a=>uuid(a.id)&&stamp(a.created_at)),'INVALID_ACCOUNTS');
  const users=new Set(s.accounts.map(a=>a.id)),profiles=new Set(s.profiles.map(a=>a.user_id));
  // Same username rules as the old signup page. Never rewrite a source identity.
  // Fixed error codes only: no usernames, phone numbers, IDs or hashes in reports.
  check(s.profiles.every(p=>users.has(p.user_id)),'PROFILE_ACCOUNT_MISSING');
  check(s.profiles.every(p=>memberName(p.username)),'PROFILE_USERNAME_INVALID');
  check(s.profiles.every(p=>username(p.username)===p.username),'PROFILE_USERNAME_NORMALIZATION_REVIEW');
  check(unique(s.profiles,p=>p.username),'PROFILE_USERNAME_DUPLICATE');
  check(s.profiles.every(p=>typeof p.phone==='string'&&/^09\d{9}$/.test(p.phone)),'PROFILE_PHONE_INVALID');
  check(unique(s.profiles,p=>p.phone),'PROFILE_PHONE_DUPLICATE');
  check(s.profiles.every(p=>['active','suspended'].includes(p.status)),'PROFILE_STATUS_INVALID');
  check(s.profiles.every(p=>stamp(p.created_at)),'PROFILE_TIMESTAMP_INVALID');
  check(s.admins.every(a=>users.has(a.user_id)&&str(a.username,1,120)&&stamp(a.created_at))&&unique(s.admins,a=>a.username),'INVALID_ADMINS');
  if(v2){check(Array.isArray(s.credentials)&&s.credentials.length===s.accounts.length&&unique(s.credentials,c=>c?.user_id)&&s.credentials.every(c=>exactFields(c,['user_id','password_hash'])&&users.has(c.user_id)&&validHash(c.password_hash)), 'INVALID_CREDENTIALS');check(s.admins.every(a=>validAdminAlias(a.username)),'ADMIN_ALIAS_INVALID');check(unique(s.admins,a=>adminAlias(a.username)),'ADMIN_ALIAS_COLLISION');}
  const matches=new Map(s.matches.map(m=>[m.id,m]));
  check(s.matches.every(m=>uuid(m.id)&&['scheduled','live','finished'].includes(m.status)&&[m.home_score,m.away_score].every(x=>x===null||int(x,0,99))&&typeof m.published==='boolean'&&(m.status!=='finished'||(m.home_score!==null&&m.away_score!==null))),'INVALID_MATCHES');
  check(s.predictions.every(p=>uuid(p.id)&&profiles.has(p.user_id)&&matches.has(p.match_id)&&int(p.home_guess,0,60)&&int(p.away_guess,0,60)&&int(p.edits,0,20)&&stamp(p.created_at)&&stamp(p.updated_at)&&Date.parse(p.updated_at)>=Date.parse(p.created_at))&&unique(s.predictions,p=>p.match_id+':'+p.user_id),'INVALID_PREDICTIONS');
  check(s.phone_legacy.every(p=>uuid(p.id)&&matches.has(p.match_id)&&str(p.participant_name,2,80)&&/^09\d{9}$/.test(p.phone)&&int(p.home_guess,0,60)&&int(p.away_guess,0,60)&&stamp(p.created_at))&&unique(s.phone_legacy,p=>p.match_id+':'+p.phone),'INVALID_PHONE_LEGACY');
  check(s.legacy.length===0,'LEGACY_ARCHIVE_ONLY');
  let pending=0,points=0;for(const p of s.predictions){const m=matches.get(p.match_id);if(m.status!=='finished'||m.home_score===null||m.away_score===null){pending++;continue;}points+=(m.home_score===p.home_guess&&m.away_score===p.away_guess)?3:(Math.sign(m.home_score-m.away_score)===Math.sign(p.home_guess-p.away_guess)?1:0);}
  const summary={total:s.predictions.length,pending,points,participants:new Set(s.predictions.map(p=>p.user_id)).size};
  check(Object.entries(summary).every(([k,v])=>s.summary[k]===v),'SOURCE_SCORE_MISMATCH');
  return {counts:s.counts,summary};
}
// Compute the private per-member reference from the already validated input.
// This is an import integrity check, not a public leaderboard generator.
export function memberScoreReference(s){
  const rows=new Map(s.profiles.map(p=>[p.user_id,{user_id:p.user_id,predictions:0,pending:0,points:0,exact_hits:0}]));
  const matches=new Map(s.matches.map(m=>[m.id,m]));
  for(const p of s.predictions){const r=rows.get(p.user_id),m=matches.get(p.match_id);r.predictions++;
    if(m.status!=='finished'||m.home_score===null||m.away_score===null){r.pending++;continue;}
    const v=m.home_score===p.home_guess&&m.away_score===p.away_guess?3:Math.sign(m.home_score-m.away_score)===Math.sign(p.home_guess-p.away_guess)?1:0;
    r.points+=v;if(v===3)r.exact_hits++;
  }return [...rows.values()];
}
const memberMismatchSQL=`SELECT count(*) FROM json_each(?) j LEFT JOIN season_leaderboard l ON l.season_id=1405 AND l.user_id=json_extract(j.value,'$.user_id') WHERE l.user_id IS NULL OR l.predictions IS NOT json_extract(j.value,'$.predictions') OR l.pending IS NOT json_extract(j.value,'$.pending') OR l.total_points IS NOT json_extract(j.value,'$.points') OR l.exact_hits IS NOT json_extract(j.value,'$.exact_hits')`;
const sql=(db,q,...p)=>db.prepare(q).bind(...p);
const emptyTables=['accounts','member_profiles','admins','predictions','legacy_predictions','legacy_phone_predictions','season_members','api_sessions','account_credentials'];
const mismatchSQL=`SELECT count(*) AS n FROM json_each(?) j LEFT JOIN matches m ON m.id=json_extract(j.value,'$.id') AND m.season_id=1405 WHERE m.id IS NULL OR m.status IS NOT json_extract(j.value,'$.status') OR m.home_score IS NOT json_extract(j.value,'$.home_score') OR m.away_score IS NOT json_extract(j.value,'$.away_score') OR m.published IS NOT json_extract(j.value,'$.published')`;
const markerSQL="SELECT payload FROM season_archive_snapshots WHERE season_id=1405 AND source_key='v3_initial_import'";
const destinationEmpty=emptyTables.map(t=>`NOT EXISTS(SELECT 1 FROM ${t})`).join(' AND ');
const sourceMatch=(db,s)=>sql(db,mismatchSQL,JSON.stringify(s.matches)).first();
const insert=(db,table,fields,rows,season=false)=>{const out=[];for(let i=0;i<rows.length;i+=100){out.push(sql(db,`INSERT INTO ${table}(${season?'season_id,':''}${fields.join(',')}) SELECT ${season?'1405,':''}${fields.map(f=>`json_extract(j.value,'$.${f}')`).join(',')} FROM json_each(?) j`,JSON.stringify(rows.slice(i,i+100))));}return out;};
export async function transfer(db,s,commit=false){
  const info=validateSnapshot(s),memberReference=memberScoreReference(s),marker=await db.prepare(markerSQL).first();
  check(marker&&JSON.parse(marker.payload).public_data_imported===true,'PUBLIC_IMPORT_MISSING');
  const mismatch=await sourceMatch(db,s),n=await db.prepare('SELECT count(*) n FROM matches WHERE season_id=1405').first();
  check(mismatch.n===0&&n.n===s.matches.length,'DESTINATION_MATCHES_CHANGED');
  const empty=await db.prepare(`SELECT CASE WHEN ${destinationEmpty} THEN 1 ELSE 0 END AS ok`).first();
  check(empty.ok===1,'DESTINATION_NOT_EMPTY');
  const withCredentials=s.format==='kaliga-private-v2';
  if(withCredentials)check(s.admins.length>0,'NO_ADMIN_ACCOUNT');
  if(!commit)return {ok:true,mode:'dry-run',...info,credentials_validated:withCredentials?s.credentials.length:0,credentials_imported:false,member_scores_validated:memberReference.length,exact_hits:memberReference.reduce((n,r)=>n+r.exact_hits,0)};
  check(Date.now()-Date.parse(s.exported_at)<=1800000&&Date.parse(s.exported_at)<=Date.now()+60000,'STALE_SNAPSHOT');
  // Entire import is one D1 batch, including repeat/race guard and scoring verification.
  const q=[sql(db,`INSERT INTO season_archive_snapshots(season_id,source_key,payload) SELECT 1405,'v3_private_history_import',CASE WHEN ${destinationEmpty} AND EXISTS(SELECT 1 FROM season_archive_snapshots WHERE season_id=1405 AND source_key='v3_initial_import' AND json_extract(payload,'$.public_data_imported')=1) AND (SELECT count(*) FROM matches WHERE season_id=1405)=? AND (${mismatchSQL.replace('SELECT count(*) AS n','SELECT count(*)')})=0 THEN json(?) ELSE NULL END`,s.matches.length,JSON.stringify(s.matches),JSON.stringify({exported_at:s.exported_at,...info,credentials_imported:withCredentials}))];
  q.push(...insert(db,'accounts',cols.accounts,s.accounts),...insert(db,'member_profiles',cols.profiles,s.profiles),...insert(db,'admins',cols.admins,s.admins));
  if(withCredentials)q.push(...insert(db,'account_credentials',['user_id','password_hash'],s.credentials));
  q.push(db.prepare('INSERT INTO season_members(season_id,user_id,joined_at) SELECT 1405,user_id,created_at FROM member_profiles'));
  q.push(...insert(db,'predictions',cols.predictions,s.predictions,true),...insert(db,'legacy_phone_predictions',cols.phone_legacy,s.phone_legacy,true));
  // A NULL payload aborts the transaction if any calculated aggregate differs.
  q.push(sql(db,`UPDATE season_archive_snapshots SET payload=CASE WHEN (SELECT count(*) FROM prediction_points WHERE season_id=1405)=? AND (SELECT count(*) FROM prediction_points WHERE season_id=1405 AND points IS NULL)=? AND (SELECT coalesce(sum(points),0) FROM prediction_points WHERE season_id=1405)=? AND (SELECT count(distinct user_id) FROM prediction_points WHERE season_id=1405)=? AND (?=0 OR (SELECT count(*) FROM account_credentials)=(SELECT count(*) FROM accounts)) AND (SELECT count(*) FROM season_leaderboard WHERE season_id=1405)=? AND (${memberMismatchSQL})=0 THEN json_set(payload,'$.predictions_imported',json('true'),'$.account_profiles_imported',json('true'),'$.legacy_predictions_imported',json('false'),'$.legacy_archive_static',json('true'),'$.accounts_imported',json(?)) ELSE NULL END WHERE season_id=1405 AND source_key='v3_initial_import'`,info.summary.total,info.summary.pending,info.summary.points,info.summary.participants,+withCredentials,memberReference.length,JSON.stringify(memberReference),withCredentials?'true':'false'));
  check(q.length<=42,'IMPORT_TOO_LARGE');
  await db.batch(q);
  return {ok:true,mode:'committed',...info,credentials_imported:withCredentials,member_scores_verified:memberReference.length,exact_hits:memberReference.reduce((n,r)=>n+r.exact_hits,0)};
}
