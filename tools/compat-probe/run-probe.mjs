import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const id=randomBytes(6).toString('hex');
const name=`kaliga-compat-${id}`;
const token=randomBytes(32).toString('hex');
const dir=mkdtempSync(join(tmpdir(),'kaliga-probe-'));
const config=resolve(`.probe-${id}.json`);
const secretFile=join(dir,'secrets.json');
const wrangler=resolve('node_modules/wrangler/bin/wrangler.js');
const run=(args)=>spawnSync(process.execPath,[wrangler,...args],{stdio:'inherit'});
writeFileSync(config,JSON.stringify({name,main:'worker.mjs',compatibility_date:'2026-12-01',workers_dev:true,preview_urls:false,vars:{PROBE_ID:id},kv_namespaces:[{binding:'KALIGA_FILES',id:'6c8182f3b9b44eb3bbf836d72fc8c87c'}]}));
writeFileSync(secretFile,JSON.stringify({PROBE_TOKEN:token}),{mode:0o600});
const results={worker:name,tests:{}};
let deploymentAttempted=false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const base=`https://${name}.saj-exp1.workers.dev`;
async function probe(path){
  try{
    const r=await fetch(base+path,{method:'POST',headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(30000)});
    const raw=await r.text();let body;try{body=JSON.parse(raw);}catch{body={error:raw.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').slice(0,200)};}
    return {http:r.status,...body};
  }catch(e){return {ok:false,error:String(e.message)};}
}
try{
  console.log('Deploying isolated temporary Worker:',name);
  deploymentAttempted=true;
  const d=run(['deploy','--config',config,'--secrets-file',secretFile]);
  if(d.status!==0)throw new Error('Temporary deploy failed; check Wrangler output.');
  for(let i=0;i<5;i++){results.tests.health=await probe('/health');if(results.tests.health.ok)break;await sleep(3000);}
  if(!results.tests.health.ok)throw new Error('Temporary Worker could not be reached.');
  for(const path of ['/bcrypt-good','/bcrypt-bad','/pbkdf2','/kv-write']){
    results.tests[path.slice(1)]=await probe(path);console.log(path,JSON.stringify(results.tests[path.slice(1)]));
  }
  if(results.tests['kv-write'].ok){
    for(let i=0;i<4;i++){results.tests['kv-read']=await probe('/kv-read');if(results.tests['kv-read'].ok)break;if(i<3)await sleep(15000);}
  }
  results.tests['kv-delete']=await probe('/kv-delete');
}catch(e){results.error=e.message;}
finally{
  if(deploymentAttempted){results.cleanup='Temporary Worker left for CPU metrics inspection; delete only this Worker after review.';}
  rmSync(config,{force:true});rmSync(dir,{recursive:true,force:true});
  console.log('\n=== KALIGA PROBE RESULT ===\n'+JSON.stringify(results,null,2));
}
