import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
let failed=0;
for(const f of readdirSync(new URL('tests/',root)).filter(f=>f.endsWith('.test.mjs')).sort()){
 console.log('\n=== '+f+' ===');
 const result=spawnSync(process.execPath,[new URL('tests/'+f,root).pathname],{stdio:'inherit'});
 if(result.status!==0)failed++;
}
if(failed)process.exitCode=1;
