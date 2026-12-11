import bcrypt from 'bcryptjs';
const password='Kaliga-V3-TEST-only!';
const hash='$2y$10$PSqxjiKSZX91CdyonWfdzOhR.JfaWZio.IZsMi3y8kLNaWzDdPPKK';
const expected='7eca5050151dd2343ff354e3dcd245e70d54bf4c2a1071668b0234b62f38c2f4';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const size=8*1024*1024;
export default {async fetch(req,env){
  if(req.method!=='POST'||!env.PROBE_TOKEN||req.headers.get('Authorization')!==`Bearer ${env.PROBE_TOKEN}`)return reply({error:'not_found'},404);
  const path=new URL(req.url).pathname;
  try {
    if(path==='/health')return reply({ok:true});
    if(path==='/bcrypt-good'||path==='/bcrypt-bad'){
      const valid=bcrypt.compareSync(path==='/bcrypt-good'?password:password+'wrong',hash);
      return reply({ok:valid===(path==='/bcrypt-good'),valid});
    }
    if(path==='/pbkdf2'){
      const enc=new TextEncoder();
      const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
      const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('kaliga-test-salt-not-real'),iterations:600000},key,256);
      const actual=Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,'0')).join('');
      return reply({ok:actual===expected,iterations:600000});
    }
    const k='__kaliga_compat_probe__:'+env.PROBE_ID;
    if(path==='/kv-write'){
      const data=new Uint8Array(size);data[0]=42;data[size-1]=91;
      await env.KALIGA_FILES.put(k,data.buffer,{expirationTtl:600});return reply({ok:true,bytes:size});
    }
    if(path==='/kv-read'){
      const v=await env.KALIGA_FILES.get(k,'arrayBuffer');
      if(!v)return reply({ok:false,reason:'not_visible_yet'});
      const data=new Uint8Array(v);return reply({ok:data.length===size&&data[0]===42&&data[size-1]===91,bytes:data.length});
    }
    if(path==='/kv-delete'){await env.KALIGA_FILES.delete(k);return reply({ok:true});}
    return reply({error:'not_found'},404);
  }catch(e){return reply({ok:false,error:String(e?.message||e).slice(0,200)},500);}
}};
