import {transfer} from './private-transfer.js';
// Staging-only, opt-in diagnostics; never uses real passwords or files.
const enc=new TextEncoder();
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
async function authorized(request,env){
  const key=env.KALIGA_MAINTENANCE_KEY;
  const candidate=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1];
  if(typeof key!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(key)||!candidate)return false;
  const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(key)),crypto.subtle.digest('SHA-256',enc.encode(candidate))]);
  let diff=0;const x=new Uint8Array(a),y=new Uint8Array(b);for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
const password='Kaliga-V3-TEST-only!';
const hash='$2y$10$PSqxjiKSZX91CdyonWfdzOhR.JfaWZio.IZsMi3y8kLNaWzDdPPKK';
const size=8*1024*1024;
export async function maintenance(request,env,path){
  if(request.method!=='POST'||!await authorized(request,env))return reply({error:'Not found'},404);
  try{
    const action=path.slice('/api/maintenance/'.length);
    if(action==='transfer-dry-run'||action==='transfer-commit'){
      const commit=action==='transfer-commit';if(commit&&(env.KALIGA_ALLOW_PRIVATE_IMPORT!=='yes'||request.headers.get('X-Confirm-Frozen')!=='YES-SOURCE-IS-FROZEN'))return reply({ok:false,error:'Import not enabled'},403);
      if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply({ok:false,error:'JSON required'},415);
      const reader=request.body?.getReader();if(!reader)return reply({ok:false,error:'No snapshot'},400);let bytes=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>1048576){await reader.cancel();return reply({ok:false,error:'Snapshot too large'},413);}parts.push(value);}const buf=new Uint8Array(bytes);let i=0;for(const part of parts){buf.set(part,i);i+=part.length;}
      try{return reply(await transfer(env.DB,JSON.parse(new TextDecoder().decode(buf)),commit));}catch(e){return reply({ok:false,error:typeof e?.code==='string'&&/^[A-Z_]+$/.test(e.code)?e.code:'Transfer rejected; no partial commit'},409);}
    }
    if(action==='ready')return reply({ok:true,kv:!!env.KALIGA_FILES,mode:'synthetic-only'});
    if(action==='bcrypt-good'||action==='bcrypt-bad'){
      const bcrypt=(await import('bcryptjs')).default;
      const valid=bcrypt.compareSync(action==='bcrypt-good'?password:password+'wrong',hash);
      return reply({ok:valid===(action==='bcrypt-good'),valid,cost:10});
    }
    if(action==='pbkdf2'){
      const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
      const result=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('kaliga-test-salt-not-real'),iterations:600000},key,256);
      const actual=Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,'0')).join('');
      return reply({ok:actual==='7eca5050151dd2343ff354e3dcd245e70d54bf4c2a1071668b0234b62f38c2f4',iterations:600000});
    }
    if(['kv-write','kv-read','kv-delete'].includes(action)){
      const id=request.headers.get('X-Probe-ID');if(!id||!/^[a-f0-9-]{36}$/.test(id))return reply({error:'Bad probe id'},400);
      if(!env.KALIGA_FILES)return reply({ok:false,error:'KV missing'},503);
      const name='__kaliga_compat_probe__:'+id;
      if(action==='kv-write'){const data=new Uint8Array(size);data[0]=42;data[size-1]=91;await env.KALIGA_FILES.put(name,data.buffer,{expirationTtl:600});return reply({ok:true,bytes:size});}
      if(action==='kv-read'){const result=await env.KALIGA_FILES.get(name,'arrayBuffer');if(!result)return reply({ok:false,reason:'not_visible_yet'});const a=new Uint8Array(result);return reply({ok:a.length===size&&a[0]===42&&a[size-1]===91,bytes:a.length});}
      await env.KALIGA_FILES.delete(name);return reply({ok:true});
    }
    if(action==='reconcile'){
      const [teams,matches,players,goals,profiles,predictions,legacy]= (await env.DB.batch(['teams','matches','players','goal_records','member_profiles','predictions','legacy_predictions'].map(t=>env.DB.prepare(`SELECT count(*) n FROM ${t}${['teams','matches','players','goal_records','predictions'].includes(t)?' WHERE season_id=1405':''}`)))).map(x=>x.results[0].n);
      const summary=await env.DB.prepare("SELECT count(*) total,coalesce(sum(CASE WHEN points IS NULL THEN 1 ELSE 0 END),0) pending,coalesce(sum(points),0) points,count(distinct user_id) participants FROM prediction_points WHERE season_id=1405").first();
      return reply({ok:true,teams,matches,players,goals,profiles,predictions,legacy,summary});
    }
    return reply({error:'Not found'},404);
  }catch{ return reply({ok:false,error:'Probe failed or unsupported'},500); }
}
