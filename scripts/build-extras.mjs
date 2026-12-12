import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const base=new URL('../',import.meta.url);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fa=x=>new Intl.NumberFormat('fa-IR').format(x);
const date=x=>new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'long',timeZone:'Asia/Tehran'}).format(new Date(x));
const link=(href,label)=>`<a href="${href}">${label}</a>`;
const head=(title)=>`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title} | کالیگا</title><link rel="stylesheet" href="/extras.css?v=110"></head>`;
const header=`<header class="k-header"><img src="/logo.png" alt="لوگوی کالیگا" width="48" height="48"><div><strong>کالیگا</strong><small class="k-muted">لیگ فوتسال روستای چاشم</small></div></header>`;
const tracking='<script defer src="/visit.js?v=110"></script>';
const bodyEnd=(enabled)=>`${enabled?tracking:''}</body></html>`;
export function renderExtras(s,r,leader,enabled=false){
 assert.equal(s.season,1405);assert.equal(r.season,1405);assert.equal(r.exported_at,s.export_info.exported_at);assert.equal(r.matches,s.matches.filter(m=>m.published).length);assert.equal(r.finished,s.matches.filter(m=>m.published&&m.status==='finished').length);assert.equal(r.teams,s.teams.length);assert.equal(r.players,s.players.length);assert.equal(leader.season,1405);assert(leader.rows.length>0&&leader.rows.every(p=>!/^\d{10}$/.test(p.username)));
 const stat=(n,label)=>`<div class="k-stat"><b>${fa(n)}</b><small>${label}</small></div>`;
 const tile=(href,small,title,desc)=>`<a class="k-tile" href="${href}"><small class="k-muted">${small}</small><h2>${title}</h2><p>${desc}</p><span>مشاهده بخش ←</span></a>`;
 const week=r.current_week==null?'فصل پایان یافته':`هفته ${fa(r.current_week)}`;
 const home=head('خانه مسابقات')+`<body class="k-home"><main class="k-wrap">${header}<section class="k-hero"><span class="k-eyebrow">فصل دوم · ${week}</span><h1>هر فصل، یک داستان</h1><p>خانه مسابقات ورزشی چاشم؛ برنامه بازی‌ها، نتایج، آمار گلزنی و پیش‌بینی‌های فصل جاری در کنار آرشیو فصل گذشته.</p><div class="k-actions"><a class="k-action" href="/1405/">مشاهده فصل ۱۴۰۵</a><a class="k-action secondary" href="/1405/account/">حساب و پیش‌بینی</a>${r.current_week==null?'':'<a class="k-action secondary" href="/1405/current/">نتایج هفته جاری</a>'}</div></section><section class="k-stats" aria-label="آمار آخرین انتشار">${stat(r.teams,'تیم')}${stat(r.finished,'بازی پایان‌یافته')}${stat(r.official_goals,'گل رسمی')}${stat(r.players,'بازیکن')}</section><p class="k-muted">آمار آرشیوی تا ${esc(date(r.exported_at))} · نتایج زنده فقط در صفحه هفته جاری</p><section class="k-grid" aria-label="انتخاب مسابقات">${tile('/1405/','فصل جاری','فصل ۱۴۰۵','جدول لیگ، برنامه بازی‌ها، گلزنان و اخبار')}${tile('/1404/','آرشیو ثابت','فصل ۱۴۰۴','نتایج، آمار و پیش‌بینی‌های فصل نخست')}${tile('/gol-koochik/','آرشیو ثابت','گل کوچک','گروه‌ها، جدول و نتایج مسابقات')}${tile('/help/','راهنمای مسابقات','پاسخ به پرسش‌ها','راهنمای پیش‌بینی، جدول و برنامه بازی‌ها')}</section><section class="k-panel"><h2>پشتیبانی و پیشنهادات</h2><p>از بخش پشتیبانی حساب کاربری پیام خصوصی ارسال کنید. پیام‌ها در سایت عمومی نمایش داده نمی‌شوند.</p><a class="k-action secondary" href="/1405/account/">ورود به حساب کاربری</a></section><footer class="k-footer">نسخه آزمایشی V3 · هنوز جایگزین سایت اصلی نشده است.${enabled?' شمارش بازدید بدون شناسه شخصی فعال است.':''}</footer></main>`+bodyEnd(enabled);
 const items=[];const add=(q,a,keys='',href='')=>items.push({q,a,keys,href});
 add('مسابقات کالیگا چند تیم و چند بازی دارد؟',`در آخرین انتشار ${fa(r.teams)} تیم، ${fa(r.matches)} مسابقه و ${fa(r.players)} بازیکن ثبت شده‌اند. ${fa(r.finished)} مسابقه پایان یافته است.`,'تعداد تیم بازی بازیکن','/1405/');
 add('هفته جاری کدام است؟',`${week}؛ نتیجه زنده در صفحه مستقل هفته جاری نمایش داده می‌شود. آمار جدول تا انتشار بعدی ثابت است.`,'هفته جاری زنده امروز','/1405/current/');
 add('جدول لیگ چگونه محاسبه می‌شود؟','برد ۳ امتیاز، مساوی ۱ امتیاز و باخت صفر امتیاز دارد. ترتیب رتبه‌بندی: امتیاز، تفاضل گل، گل زده و تعداد برد. جدول هنگام انتشار از نتایج رسمی تولید می‌شود.','امتیاز رده بندی تفاضل','/1405/#standings');
 add('امتیاز پیش‌بینی چگونه محاسبه می‌شود؟','نتیجه کاملاً دقیق ۳ امتیاز، تشخیص صحیح برد یا مساوی ۱ امتیاز و پیش‌بینی نادرست صفر امتیاز دارد. امتیازات پس از بررسی دستی منتشر می‌شوند.','مسابقه پیش بینی امتیاز دقیق','/1405/#leaderboard');
 add('چگونه پیش‌بینی ثبت کنم؟','وارد حساب فعال خود شوید. مسابقات قابل پیش‌بینی در حساب نمایش داده می‌شوند. ثبت و ویرایش فقط تا مهلت رسمی سرور و در صورت باز بودن پیش‌بینی مجاز است.','ثبت نام ورود پیش بینی زمان مهلت','/1405/account/');
 add('اگر رمز عبور را فراموش کردم چه کنم؟','بازیابی رمز از طریق مدیر و پس از تأیید مالکیت حساب انجام می‌شود. رمز فعلی یا اطلاعات محرمانه خود را در پیام عمومی قرار ندهید.','رمز فراموش بازیابی پشتیبانی','/1405/account/');
 add('چگونه پیام پشتیبانی بفرستم؟','در بخش حساب کاربری، تب پشتیبانی را باز کنید. پیام خصوصی شما به مدیر می‌رسد؛ به محض انتقال نهایی حساب‌ها این مسیر قابل استفاده خواهد بود.','تماس انتقاد پیشنهاد تیکت','/1405/account/');
 add('چرا بعضی گل‌ها به بازیکن نسبت داده نشده‌اند؟','نتایج انضباطی و گل‌های فاقد انتساب معتبر ممکن است در آمار رسمی تیم لحاظ شوند اما در جدول گلزنان ثبت نشوند. وضعیت در انتظار تأیید نیز در آمار مشخص می‌شود.','گلزن انضباطی گل','/1405/#goals');
 if(r.standings.length){const t=r.standings[0];add('صدرنشین جدول لیگ کدام تیم است؟',`${t.name} با ${fa(t.points)} امتیاز در صدر آخرین جدول منتشرشده قرار دارد.`,'صدر صدرنشین رتبه اول','/1405/#standings');}
 if(r.scorers.length){const top=r.scorers.filter(x=>x.total===r.scorers[0].total);add('بهترین گلزن فصل کیست؟',`${top.map(x=>x.name+' ('+x.team+')').join('، ')} با ${fa(top[0].total)} گل، بیشترین گل ثبت‌شده را دارد.`,'آقای گل گلزن بهترین برتر','/1405/#goals');}
 for(const t of r.standings){add(`وضعیت تیم ${t.name} در جدول`,`${fa(t.played)} بازی، ${fa(t.w)} برد، ${fa(t.d)} مساوی، ${fa(t.l)} باخت، ${fa(t.gf)} گل زده، ${fa(t.ga)} گل خورده و ${fa(t.points)} امتیاز.`,'آمار تیم '+t.name,'/1405/#standings');}
 const names=new Map(s.teams.map(t=>[t.id,t.name]));for(let w=1;w<=11;w++){const games=s.matches.filter(m=>m.published&&m.week_number===w).sort((a,b)=>a.match_number-b.match_number);if(games.length)add(`برنامه و نتایج هفته ${fa(w)}`,games.map(m=>`${names.get(m.home_team_id)} — ${names.get(m.away_team_id)}: ${m.status==='finished'?fa(m.home_score)+' به '+fa(m.away_score):m.status==='live'?'در حال برگزاری در زمان آخرین انتشار':(m.match_date?date(m.match_date+'T12:00:00+03:30'):'تاریخ اعلام نشده')+'، '+(m.kickoff_time||'ساعت اعلام نشده')}`).join('\n'),'برنامه مسابقات هفته '+w,'/1405/#matches');}
 const help=head('راهنمای مسابقات')+`<body class="k-help"><main class="k-wrap">${header}<a href="/">بازگشت به خانه</a><section class="k-hero"><span class="k-eyebrow">راهنمای استاتیک</span><h1>پاسخ‌های کالیگا</h1><p>پرسش‌های متداول، نتایج و آمار منتشرشده را جستجو کنید. این راهنما مدل هوش مصنوعی مولد نیست و هیچ پیام یا پرسشی را به سرور ارسال نمی‌کند.</p><label for="help-search">جستجو در راهنما</label><input id="help-search" type="search" placeholder="مثلاً گلزن برتر یا هفته ۷" autocomplete="off"><p id="help-status" class="k-muted" aria-live="polite">${fa(items.length)} پاسخ آماده</p></section><section class="k-panel" aria-label="پرسش‌های متداول">${items.map(x=>`<details data-search="${esc(x.keys)}"><summary>${esc(x.q)}</summary><p style="white-space:pre-line">${esc(x.a)}</p>${x.href?link(x.href,'مشاهده اطلاعات مرتبط ←'):''}</details>`).join('')}</section><footer class="k-footer">آمار آخرین انتشار: ${esc(date(r.exported_at))} · برای سؤالات دیگر از پشتیبانی استفاده کنید.</footer></main><script defer src="/help/search.js?v=110"></script>`+bodyEnd(enabled);
 return {home,help,count:items.length};
}
// Integrate with the exact existing entrypoint, preserving all existing API logic.
// This operation is idempotent and aborts on unknown structure; no blind rewrite.
export function integrateWorker(source){
 const marker='// KALIGA_EXTRAS_110';
 if(source.includes(marker)){assert(source.includes("import {collectView,extrasStatus,isSupportWrite,notifySupport} from './site-extras.js';"));assert(source.includes("path==='/api/visit'"));return source;}
 const route="const url = new URL(request.url), path = url.pathname;";
 const workflow="try { return await workflow(request, env, path); } catch (e)";
 const health="session_roles_ready:sessionRoles,expected:";
 for(const x of [route,workflow,health,"async fetch(request, env) {"]){assert.equal(source.split(x).length,2,'Unexpected worker entrypoint: '+x);}
 return marker+"\nimport {collectView,extrasStatus,isSupportWrite,notifySupport} from './site-extras.js';\n"+source.replace('async fetch(request, env) {','async fetch(request, env, ctx) {').replace(route,route+"\n    if(path==='/api/visit')return collectView(request,env);\n    if(path==='/api/extras'&&request.method==='GET')return json(extrasStatus(env));").replace(workflow,"try { const result=await workflow(request, env, path); if(result.ok&&isSupportWrite(request,path)&&extrasStatus(env).telegram_configured&&ctx?.waitUntil)ctx.waitUntil(notifySupport(env)); return result; } catch (e)").replace(health,"session_roles_ready:sessionRoles,extras_release:'1.1.0',expected:");
}
export function augment(html,enabled,nav=false){
 html=html.replaceAll(tracking,'');if(nav&&!html.includes('id="kaliga-extras-nav"')){assert(html.includes('</main>'));html=html.replace('</main>','<nav id="kaliga-extras-nav" class="k-linkbar" aria-label="پیوندهای کالیگا"><a href="/">خانه</a><a href="/help/">راهنمای مسابقات</a><a href="/1405/account/">حساب و پشتیبانی</a></nav></main>');if(!html.includes('/extras.css?v=110'))html=html.replace('</head>','<link rel="stylesheet" href="/extras.css?v=110"></head>');}if(enabled){assert(html.includes('</body>'));html=html.replace('</body>',tracking+'</body>');}return html;
}
export function build(root=base){
 const read=p=>readFileSync(new URL(p,root),'utf8'),write=(p,v)=>writeFileSync(new URL(p,root),v),json=p=>JSON.parse(read(p));
 const enabled=process.env.KALIGA_BUILD_ANALYTICS==='1',s=json('data/1405-public.json'),r=json('data/1405-generated-report.json'),leader=json('data/1405-leaderboard.json');
 const output=renderExtras(s,r,leader,enabled);const worker=integrateWorker(read('src/index.js'));
 const targets=['public/1405/index.html','public/1404/index.html','public/gol-koochik/index.html','public/1405/current/index.html'];const changed=targets.map(p=>[p,augment(read(p),enabled,p==='public/1405/index.html')]);
 mkdirSync(new URL('public/help/',root),{recursive:true});write('public/index.html',output.home);write('public/help/index.html',output.help);for(const [p,html] of changed)write(p,html);write('src/index.js',worker);console.log(JSON.stringify({extras_release:'1.1.0',help_answers:output.count,analytics_client:enabled,finished:r.finished,teams:r.teams}));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)build();
