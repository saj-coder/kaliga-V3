'use strict';
const $=id=>document.getElementById(id),hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join(''),random=()=>hex(crypto.getRandomValues(new Uint8Array(16))),pw=()=> 'QA-'+random(),status=s=>$('status').textContent=s;
let report=[];function show(){ $('report').textContent=JSON.stringify({qa:true,runner:'1.2.0-r2',passed:report.filter(x=>x.ok).length,failed:report.filter(x=>!x.ok).length,checks:report},null,2); }
async function request(path,method='GET',body,token){const headers={};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;const r=await fetch(path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error'});let d;try{d=await r.json();}catch{d={};}return {status:r.status,data:d};}
function verify(condition){if(!condition)throw Error('ASSERTION_FAILED');}
async function check(name,path,method,body,token,expected,test){status(name);let r;try{r=await request(path,method,body,token);verify(r.status===expected);if(test)verify(test(r.data));report.push({name,ok:true,http:r.status});show();return r.data;}catch{report.push({name,ok:false,http:r?.status??0,code:'CHECK_FAILED'});show();throw Error('CHECK_FAILED');}}
// Launch both requests before waiting for either response. Server-side throttling,
// not browser/network round-trip duration, determines which request is rejected.
async function checkPair(createName,cooldownName,path,body,token,expected,test){
 status(cooldownName);
 const attempts=await Promise.allSettled([request(path,'POST',body,token),request(path,'POST',body,token)]);
 const results=attempts.map(x=>x.status==='fulfilled'?x.value:{status:0,data:{}});
 const accepted=results.filter(r=>r.status===expected&&test(r.data));
 const denied=results.filter(r=>r.status===409);
 const pair=results.map(r=>r.status);
 const createOK=accepted.length>0, cooldownOK=accepted.length===1&&denied.length===1;
 report.push({name:createName,ok:createOK,http:accepted[0]?.status??pair[0],...(!createOK?{code:'CHECK_FAILED'}:{})});
 report.push({name:cooldownName,ok:cooldownOK,http:denied[0]?.status??pair[1],http_pair:pair,...(!cooldownOK?{code:'CHECK_FAILED'}:{})});
 show();verify(createOK&&cooldownOK);return accepted[0].data;
}
async function action(fn){const buttons=[...document.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{await fn();}catch{status('عملیات ناموفق بود. گزارش بدون رمز را ارسال کنید.');}finally{buttons.forEach(b=>b.disabled=false);}}
$('generate').onclick=()=>$('admin').value=pw();
$('unlock').onclick=()=>action(async()=>{const r=await request('/api/qa/unlock','POST',{key:$('key').value.trim()});$('key').value='';verify(r.status===200);status('دسترسی آزمایشی باز شد.');});
$('lock').onclick=()=>action(async()=>{await request('/api/qa/lock','POST');$('credentials').textContent='';$('admin').value='';status('دسترسی بسته شد.');});
$('setup').onclick=()=>action(async()=>{const r=await request('/api/qa/setup','POST',{password:$('admin').value});if(r.status===409&&r.data.error==='QA_ALREADY_INITIALIZED'){status('قبلاً آماده شده؛ رمز مدیر قبلی را وارد کنید.');return;}verify(r.status===201);status('مدیر و دو بازی آزمایشی آماده شدند.');});
$('copy').onclick=()=>navigator.clipboard.writeText($('report').textContent).then(()=>status('گزارش کپی شد.')).catch(()=>status('گزارش را دستی کپی کنید.'));
$('run').onclick=()=>action(async()=>{report=[];show();$('credentials').textContent='';const secret=$('admin').value;verify(/^QA-[a-f0-9]{32}$/.test(secret));const c=check,base='/api/member/seasons/1405/',a='/api/admin/seasons/1405/',auth='/api/auth/',ticket='/api/member/tickets',adminTicket='/api/admin/tickets';const name='qa_'+random().slice(0,12),name2='qa_'+random().slice(0,12),password=pw(),newPassword=pw(),password2=pw();const phone=()=> '09'+Array.from(crypto.getRandomValues(new Uint8Array(9)),n=>n%10).join('');let p=phone(),p2=phone();while(p===p2)p2=phone();const fixture=(await c('qa_isolated','/api/qa/status','GET',undefined,undefined,200,d=>d.qa&&d.initialized)).fixture;
 await c('health','/api/health','GET',undefined,undefined,200,d=>d.schema_ready&&d.launch_release==='1.2.0');
 await c('auth_ready',auth+'status','GET',undefined,undefined,200,d=>d.ready&&d.registration_enabled);
 const admin=(await c('admin_login',auth+'login','POST',{role:'admin',username:fixture.admin,password:secret},undefined,200,d=>d.role==='admin'&&d.token)).token;
 await c('wrong_password',auth+'login','POST',{role:'admin',username:fixture.admin,password:password2},undefined,401);
 const member=(await c('registration',auth+'register','POST',{username:name,password,phone:p},undefined,201,d=>d.role==='member'&&d.token)).token;
 const other=(await c('second_registration',auth+'register','POST',{username:name2,password:password2,phone:p2},undefined,201,d=>d.token)).token;
 await c('duplicate_username',auth+'register','POST',{username:name,password,phone:p2},undefined,409);
 await c('anonymous_denied',base+'summary','GET',undefined,undefined,401);
 await c('member_admin_denied','/api/admin/launch/status','GET',undefined,member,403);
 await c('admin_member_denied',base+'summary','GET',undefined,admin,403);
 await c('open_match',base+'open_matches','GET',undefined,member,200,d=>d.matches.some(m=>m.id===fixture.open_id)&&!d.matches.some(m=>m.id===fixture.closed_id));
 const pred={match_id:fixture.open_id,home_guess:2,away_guess:1};await checkPair('prediction_create','prediction_cooldown',base+'predictions',pred,member,200,d=>d.id);
 await c('prediction_deadline',base+'predictions','POST',{...pred,match_id:fixture.closed_id},member,409);
 const t=(await checkPair('support_create','support_cooldown',ticket,{subject:'QA '+name,body:'پیام کاملاً ساختگی'},member,201,d=>d.ticket_id)).ticket_id;
 await c('support_isolation',ticket+'/'+t,'GET',undefined,other,404);
 await c('admin_reply',adminTicket+'/'+t+'/messages','POST',{body:'پاسخ آزمایشی مدیر',status:'closed'},admin,201,d=>d.status==='closed');
 await c('reply_visible',ticket+'/'+t,'GET',undefined,member,200,d=>d.ticket.status==='closed'&&d.messages.length===2);
 await c('closed_ticket_denied',ticket+'/'+t+'/messages','POST',{body:'QA closed'},member,409);
 await new Promise(resolve=>setTimeout(resolve,5600));await c('prediction_edit',base+'predictions','POST',{...pred,home_guess:3},member,200,d=>d.edits>=1);
 await c('prediction_history',base+'predictions','GET',undefined,member,200,d=>d.predictions.some(p=>p.match_id===fixture.open_id&&p.home_guess===3));
 await c('weekly_export',a+'prediction_export?week='+fixture.week,'GET',undefined,admin,200,d=>d.predictions.some(p=>p.username===name&&p.home_guess===3)&&!d.predictions.some(p=>'phone'in p||'password_hash'in p));
 const members=(await c('admin_member_list',a+'members?limit=100','GET',undefined,admin,200,d=>d.members.some(m=>m.username===name2))).members;const target=members.find(m=>m.username===name2).user_id,resetPw=pw();
 await c('member_reset_denied',auth+'reset-member-password','POST',{current_password:password,new_password:resetPw,target_user_id:target,identity_verified:true},member,403);
 await c('admin_password_reset',auth+'reset-member-password','POST',{current_password:secret,new_password:resetPw,target_user_id:target,identity_verified:true},admin,200,d=>d.sessions_revoked);
 await c('reset_session_revoked',base+'summary','GET',undefined,other,401);
 const resetLogin=(await c('reset_password_login',auth+'login','POST',{role:'member',username:name2,password:resetPw},undefined,200,d=>d.token)).token;
 await c('suspend_test_member',a+'members/'+encodeURIComponent(target),'PUT',{status:'suspended'},admin,200,d=>d.ok);
 await c('suspended_session_denied',base+'summary','GET',undefined,resetLogin,403);
 await c('admin_analytics','/api/admin/analytics','GET',undefined,admin,200,d=>Number.isSafeInteger(d.views)&&Array.isArray(d.daily));
 const post=(await c('draft_news',a+'posts','POST',{title:'QA draft '+name,caption:'متن آزمایشی',pinned:false,published:false},admin,201,d=>d.id)).id;
 await c('draft_not_public','/api/seasons/1405/posts','GET',undefined,undefined,200,d=>!d.posts.some(p=>p.id===post));
 await c('account_change_password',auth+'change-password','POST',{current_password:password,new_password:newPassword},member,200,d=>d.sessions_revoked);
 await c('old_session_revoked',base+'summary','GET',undefined,member,401);
 const login=(await c('new_password_login',auth+'login','POST',{role:'member',username:name,password:newPassword},undefined,200,d=>d.token)).token;
 await c('logout',auth+'logout','POST',undefined,login,200,d=>d.ok);
 await c('logout_session_revoked',base+'summary','GET',undefined,login,401);
 // Credentials remain only in the private browser UI; never in copied report.
 $('credentials').textContent='Member: '+name+'\nPassword: '+newPassword+'\nAdmin: '+fixture.admin+'\nAdmin password: (entered above)';status('تمام آزمون‌های اجراشده موفق بودند. گزارش را ارسال کنید.');});
