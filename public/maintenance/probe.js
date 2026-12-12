'use strict';
const $=id=>document.getElementById(id);
$('go').onclick=async()=>{
  const key=$('key').value.trim();if(!/^[A-Za-z0-9_-]{32,128}$/.test(key)){$('message').textContent='کلید موقت باید حداقل ۳۲ نویسه انگلیسی داشته باشد.';return;}
  $('key').value='';$('key').type='password';$('go').disabled=true;$('copy').disabled=true;
  const id=crypto.randomUUID(),result={};
  const run=async action=>{try{const response=await fetch('/api/maintenance/'+action,{method:'POST',headers:{'X-Kaliga-Probe-Key':key,'X-Probe-ID':id},cache:'no-store'});let body;const raw=await response.text();try{body=JSON.parse(raw);}catch{body={ok:false,code:/\b1102\b|exceeded resource limits/i.test(raw)?'WORKER_RESOURCE_LIMIT':'NON_JSON_RESPONSE'};}return {http:response.status,...body};}catch{return {ok:false,error:'Network error'};}};
  const show=()=>{$('result').textContent=JSON.stringify(result,null,2);};
  try{result.ready=await run('ready');show();if(!result.ready.ok){const messages={SECRET_NOT_BOUND:'کلید در محیط اجرای سایت در دسترس نیست.',SECRET_FORMAT_INVALID:'قالب کلید ذخیره‌شده معتبر نیست.',KEY_NOT_RECEIVED:'کلید به بک‌اند نرسیده است.',KEY_FORMAT_INVALID:'قالب کلید ارسالی معتبر نیست.',KEY_MISMATCH:'کلید واردشده با مقدار ذخیره‌شده یکسان نیست.'};$('message').textContent=messages[result.ready.code]||'مسیر آزمایش پاسخ معتبر نداد؛ گزارش را ارسال کن.';return;}
    for(const name of ['bcrypt-good','bcrypt-bad','pbkdf2','kv-write','kv-read']){$('message').textContent='آزمایش: '+name;result[name]=await run(name);show();}
    if(result['kv-read'].reason==='not_visible_yet'){await new Promise(r=>setTimeout(r,3000));result['kv-read-retry']=await run('kv-read');show();}
  }finally{if(result.ready?.ok&&result['kv-write']){result['kv-delete']=await run('kv-delete');show();}$('go').disabled=false;$('copy').disabled=false;if(result.ready?.ok)$('message').textContent='نتیجه آماده است. فقط همین گزارش را ارسال کن.';}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('result').textContent);$('message').textContent='نتیجه کپی شد.';}catch{$('message').textContent='متن نتیجه را دستی کپی کن.';}};
$('make').onclick=()=>{const a=crypto.getRandomValues(new Uint8Array(32));$('key').value=Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');$('key').type='text';$('key').select();$('message').textContent='این کلید را فقط برای تنظیم محرمانه کلادفلر کپی کن. آن را برای کسی نفرست.';};
// No personal data, raw responses, or secret values are shown in reports.
const transferVersion='1.0.1';
function parseSnapshot(text){
 text=text.replace(/^\uFEFF/,'').trim();
 if(text.startsWith('{'))return JSON.parse(text);
 const m=text.match(/^"?snapshot"?[ \t]*\r?\n([\s\S]+)$/);
 if(!m)throw Object.assign(Error(),{code:'CSV_HEADER_INVALID'});
 const field=m[1].trim();
 return JSON.parse(field.startsWith('"')&&field.endsWith('"')?field.slice(1,-1).replace(/""/g,'"'):field);
}
const safeCodes=new Set(['INVALID_FORMAT','INVALID_COUNTS','INVALID_ACCOUNTS','INVALID_PROFILES','PROFILE_ACCOUNT_MISSING','PROFILE_USERNAME_INVALID','PROFILE_USERNAME_NORMALIZATION_REVIEW','PROFILE_USERNAME_DUPLICATE','PROFILE_PHONE_INVALID','PROFILE_PHONE_DUPLICATE','PROFILE_STATUS_INVALID','PROFILE_TIMESTAMP_INVALID','ADMIN_ALIAS_INVALID','ADMIN_ALIAS_COLLISION','INVALID_ADMINS','INVALID_CREDENTIALS','ADMIN_ALIAS_REVIEW_REQUIRED','INVALID_MATCHES','INVALID_PREDICTIONS','INVALID_PHONE_LEGACY','INVALID_LEGACY','LEGACY_ARCHIVE_ONLY','SOURCE_SCORE_MISMATCH','PUBLIC_IMPORT_MISSING','DESTINATION_MATCHES_CHANGED','DESTINATION_NOT_EMPTY','NO_ADMIN_ACCOUNT','STALE_SNAPSHOT','IMPORT_TOO_LARGE','CREDENTIAL_SNAPSHOT_REQUIRED','PROBE_FAILED','SECRET_NOT_BOUND','SECRET_FORMAT_INVALID','KEY_NOT_RECEIVED','KEY_FORMAT_INVALID','KEY_MISMATCH']);
for(const k of ['accounts','profiles','admins','predictions','legacy','phone_legacy','matches']){safeCodes.add('INVALID_ROWS_'+k);safeCodes.add('DUPLICATE_'+k);}
const safeText=new Map([['Not found','REQUEST_NOT_AUTHORIZED_OR_ROUTE_MISSING'],['Snapshot too large','SERVER_SIZE_LIMIT'],['Transfer rejected; no partial commit','SERVER_TRANSFER_REJECTED'],['Import not enabled','IMPORT_DISABLED'],['JSON required','JSON_REQUIRED'],['No snapshot','NO_SNAPSHOT']]);
function safeError(body){const e=body?.code||body?.error;return safeCodes.has(e)?e:safeText.get(e)||'SERVER_ERROR';}
function classifyResponse(status,raw){
 if(/\b1102\b|exceeded resource limits|CPU time limit/i.test(raw))return 'WORKER_RESOURCE_LIMIT';
 if(status===413)return 'SERVER_SIZE_LIMIT';
 if(status===429)return 'RATE_LIMIT';
 return 'NON_JSON_RESPONSE';
}
let approvedFile=null;
$('snapshot').onchange=()=>{approvedFile=null;$('commit').disabled=true;};
async function privateTransfer(commit){
 const key=$('key').value.trim(),file=$('snapshot').files[0];
 const report={transfer_version:transferVersion,mode:commit?'commit':'dry-run'};
 const show=(message)=>{$('result').textContent=JSON.stringify(report,null,2);$('copy').disabled=false;$('message').textContent=message;};
 if(!/^[A-Za-z0-9_-]{32,128}$/.test(key)||!file){report.code='KEY_OR_FILE_MISSING';show('کلید و فایل معتبر لازم است.');return;}
 if(commit&&(approvedFile!==file||!confirm('آیا ثبت و ویرایش اطلاعات در سایت قدیمی واقعاً متوقف شده و نسخه پشتیبان امن داری؟'))){return;}
 $('dry').disabled=true;$('commit').disabled=true;$('key').type='password';$('result').textContent='';
 try{
  report.file_bytes=file.size;
  if(file.size>2*1024*1024){report.code='LOCAL_FILE_TOO_LARGE';show('حجم فایل بیش از حد مجاز است.');return;}
  let text;try{text=await file.text();}catch{report.code='FILE_READ_FAILED';show('خواندن فایل ممکن نشد.');return;}
  let snapshot;try{snapshot=parseSnapshot(text);}catch(e){report.code=e?.code==='CSV_HEADER_INVALID'?'CSV_HEADER_INVALID':'SNAPSHOT_JSON_INVALID';show('ساختار فایل قابل خواندن نیست؛ فقط گزارش را ارسال کن.');return;}
  if(!snapshot||typeof snapshot!=='object'||!['kaliga-private-v1','kaliga-private-v2'].includes(snapshot.format)){report.code='INVALID_FORMAT';show('نوع فایل انتقال معتبر نیست.');return;}
  report.file_format=snapshot.format;
  report.local_counts={};for(const k of ['accounts','credentials','profiles','admins','predictions','legacy','phone_legacy','matches'])if(Array.isArray(snapshot[k]))report.local_counts[k]=snapshot[k].length;
  // Season 1404 is a public static aggregate only. Never send its individual votes.
  if(!Array.isArray(snapshot.legacy)||snapshot.counts?.legacy!==snapshot.legacy.length){report.code='INVALID_COUNTS';show('تعداد رکوردهای آرشیو معتبر نیست.');return;}
  report.legacy_excluded=snapshot.legacy.length;
  snapshot.legacy=[];snapshot.counts.legacy=0;
  const body=JSON.stringify(snapshot);report.request_bytes=new TextEncoder().encode(body).length;
  if(report.request_bytes>1048576){report.code='SERVER_SIZE_LIMIT';show('حجم داده از حد فعلی سرور بیشتر است.');return;}
  const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
  if(commit)headers['X-Confirm-Frozen']='YES-SOURCE-IS-FROZEN';
  let r;try{r=await fetch('/api/maintenance/transfer-'+(commit?'commit':'dry-run'),{method:'POST',headers,body,cache:'no-store',redirect:'error'});}catch{report.code='NETWORK_OR_REDIRECT';show('ارتباط با مسیر انتقال برقرار نشد؛ گزارش را ارسال کن.');return;}
  report.http=r.status;
  let raw;try{raw=await r.text();}catch{report.code='RESPONSE_READ_FAILED';show('خواندن پاسخ سرور ممکن نشد.');return;}
  let result;try{result=JSON.parse(raw);}catch{report.code=classifyResponse(r.status,raw);show('سرور پاسخ معتبر نداد؛ فقط گزارش را ارسال کن.');return;}
  report.ok=r.ok&&result?.ok===true;
  if(!report.ok){report.code=safeError(result);show('تطبیق یا ثبت ناموفق بود؛ فقط گزارش را ارسال کن.');return;}
  for(const [k,keys] of [['counts',['accounts','profiles','admins','predictions','legacy','phone_legacy','matches']],['summary',['total','pending','points','participants']]]){report[k]={};for(const key of keys)if(Number.isSafeInteger(result?.[k]?.[key]))report[k][key]=result[k][key];}
  if(Number.isSafeInteger(result.credentials_validated))report.credentials_validated=result.credentials_validated;
  if(typeof result.credentials_imported==='boolean')report.credentials_imported=result.credentials_imported;
  if(!commit){approvedFile=file;try{const ready=await fetch('/api/maintenance/ready',{method:'POST',headers:{'X-Kaliga-Probe-Key':key},cache:'no-store',redirect:'error'});const info=await ready.json();$('commit').disabled=!(ready.ok&&info.ok&&info.private_commit_enabled&&snapshot.format==='kaliga-private-v2');}catch{report.commit_readiness='UNAVAILABLE';}show('تطبیق انجام شد؛ فقط گزارش بدون اطلاعات فردی را ارسال کن.');}
  else{show('ثبت نهایی انجام شد.');$('key').value='';$('snapshot').value='';approvedFile=null;}
 }catch{report.code='UNEXPECTED_CLIENT_ERROR';show('خطای غیرمنتظره؛ فقط گزارش را ارسال کن.');approvedFile=null;}
 finally{$('dry').disabled=false;}
}
$('dry').onclick=()=>privateTransfer(false);$('commit').onclick=()=>privateTransfer(true);
