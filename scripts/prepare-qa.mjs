import {readFileSync,writeFileSync,mkdirSync,cpSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
export function configuration(original,id){
 assert(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id||''),'KALIGA_QA_DB_ID missing or invalid');
 assert(original.name==='kaliga-v3'&&original.d1_databases?.some(x=>x.binding==='DB'),'Unexpected production config');
 assert(!original.d1_databases.some(x=>x.database_id.toLowerCase()===id.toLowerCase()),'REFUSED: production database ID');
 return {name:'kaliga-v3-qa',main:'src/qa-entry.js',compatibility_date:original.compatibility_date,workers_dev:true,preview_urls:false,d1_databases:[{binding:'DB',database_name:'kaliga-v3-qa-db',database_id:id,migrations_dir:'migrations'}],vars:{KALIGA_QA_ONLY:'yes'},assets:{directory:'./public',run_worker_first:['/api/*'],html_handling:'auto-trailing-slash'}};
}
export function prepare(root=process.cwd(),id=process.env.KALIGA_QA_DB_ID){
 const config=configuration(JSON.parse(readFileSync(join(root,'wrangler.jsonc'),'utf8')),id);
 if(process.env.WRANGLER_CI_OVERRIDE_NAME&&process.env.WRANGLER_CI_OVERRIDE_NAME!=='kaliga-v3-qa')throw Error('REFUSED: not QA Worker');
 writeFileSync(join(root,'wrangler.qa.json'),JSON.stringify(config,null,2));
 cpSync(join(root,'qa-assets'),join(root,'public/qa'),{recursive:true});
 const banner='<div style="background:#8a3812;color:white;padding:12px;text-align:center;font-weight:bold" role="status">محیط آزمایشی — داده‌های ساختگی؛ حساب واقعی وارد نکنید. <a style="color:white" href="/qa/">کنترل آزمون</a></div>';
 function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory()){if(e.name!=='qa')walk(p);}else if(e.name.endsWith('.html')){let s=readFileSync(p,'utf8');if(!s.includes('محیط آزمایشی — داده‌های ساختگی')){s=s.replace(/<body\b[^>]*>/i,x=>x+banner).replace('</head>','<meta name="robots" content="noindex,nofollow"></head>');writeFileSync(p,s);}}}}
 walk(join(root,'public'));
 const headers=join(root,'public/_headers');const hs=readFileSync(headers,'utf8');if(!hs.includes('/qa/*'))writeFileSync(headers,hs+"\n/qa/*\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'\n");
 for(const p of ['public/1405/admin/admin.js','public/1405/account/account.js']){const f=join(root,p),s=readFileSync(f,'utf8');writeFileSync(f,s.replace(/credentials\s*:\s*(['"])omit\1/g,"credentials:'same-origin'"));}
 console.log('QA config prepared; production configuration unchanged.');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)prepare();
