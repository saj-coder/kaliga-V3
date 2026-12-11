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
function parseSnapshot(text){text=text.replace(/^\uFEFF/,'').trim();if(text.startsWith('{'))return JSON.parse(text);const m=text.match(/^"?snapshot"?\r?\n([\s\S]+)$/);if(!m)throw Error('CSV header');const field=m[1].trim();if(field.startsWith('"')&&field.endsWith('"'))return JSON.parse(field.slice(1,-1).replace(/""/g,'"'));return JSON.parse(field);}
$('dry').onclick=async()=>{
  const key=$('key').value.trim(),file=$('snapshot').files[0];if(!/^[A-Za-z0-9_-]{32,128}$/.test(key)||!file||file.size>2*1024*1024){$('message').textContent='کلید و فایل معتبر لازم است.';return;}
  $('dry').disabled=true;$('key').value='';$('key').type='password';$('result').textContent='';
  try{const snapshot=parseSnapshot(await file.text());const r=await fetch('/api/maintenance/transfer-dry-run',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(snapshot),cache:'no-store'});$('result').textContent=JSON.stringify(await r.json(),null,2);$('message').textContent='فقط گزارش بدون اطلاعات فردی نمایش داده شد.';$('copy').disabled=false;}catch{$('message').textContent='فایل یا ارتباط معتبر نیست.';}finally{$('dry').disabled=false;$('snapshot').value='';}
};
