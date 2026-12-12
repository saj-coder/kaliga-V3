// Optional auxiliary services. No user identity, messages, credentials or IPs are stored or sent.
const pages=new Set(['/','/1405/','/1404/','/gol-koochik/','/1405/current/','/help/']);
const response=(status)=>new Response(null,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export const extrasStatus=env=>({release:'1.1.0',analytics_enabled:env.KALIGA_ANALYTICS_ENABLED==='1',telegram_configured:env.KALIGA_TELEGRAM_ENABLED==='1'&&/^\d+:[A-Za-z0-9_-]+$/.test(env.KALIGA_TELEGRAM_TOKEN||'')&&/^-?\d+$/.test(env.KALIGA_TELEGRAM_CHAT_ID||'')});
export async function collectView(request,env){
 if(request.method!=='POST')return response(405);
 if(env.KALIGA_ANALYTICS_ENABLED!=='1'||request.headers.get('Sec-GPC')==='1'||request.headers.get('DNT')==='1')return response(204);
 const url=new URL(request.url);if(request.headers.get('Origin')!==url.origin||!['same-origin',null].includes(request.headers.get('Sec-Fetch-Site')))return response(403);
 if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return response(415);
 if(Number(request.headers.get('Content-Length')||0)>512)return response(413);
 try{
 const reader=request.body?.getReader();if(!reader)return response(400);let total=0,chunks=[];while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>512){await reader.cancel();return response(413);}chunks.push(value);}const buf=new Uint8Array(total);let offset=0;for(const c of chunks){buf.set(c,offset);offset+=c.byteLength;}const b=JSON.parse(new TextDecoder().decode(buf));
 if(!b||!pages.has(b.page))return response(400);
 const device=['mobile','tablet','desktop','unknown'].includes(b.device)?b.device:'unknown';
 const ua=request.headers.get('User-Agent')||'';if(/bot|crawler|spider|preview/i.test(ua))return response(204);
 let source='';if(typeof b.source==='string'&&b.source){const host=b.source.toLowerCase();const domains=['kaliga.ir','t.me','telegram.me','instagram.com','whatsapp.com','bing.com','duckduckgo.com','yandex.com','google.com','google.de','google.co.uk'];const found=domains.find(d=>host===d||host.endsWith('.'+d));source=found?'https://'+found:'other';}
 await env.DB.prepare('INSERT INTO page_views(page_path,referrer,user_agent) VALUES(?,?,?)').bind(b.page,source,device==='unknown'?'':device).run();return response(204);
 }catch{return response(503);}
}
export function isSupportWrite(request,path){return request.method==='POST'&&/^\/api\/member\/tickets(?:\/[^/]+\/messages)?$/.test(path);}
export async function notifySupport(env,send=fetch){
 if(!extrasStatus(env).telegram_configured)return false;
 try{const r=await send('https://api.telegram.org/bot'+env.KALIGA_TELEGRAM_TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:env.KALIGA_TELEGRAM_CHAT_ID,text:'کالیگا: یک پیام جدید در بخش پشتیبانی ثبت شد. برای مشاهده، وارد پنل مدیریت شوید.'}),signal:AbortSignal.timeout(5000)});if(!r.ok)return false;return (await r.json()).ok===true;}catch{return false;}
}
