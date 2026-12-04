const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:8086',api='https://rumbo-entrenador.jose-arial.workers.dev',password='clave-sintetica-copias-modulos-12345';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH==='bundled'?undefined:(process.env.CHROMIUM_PATH||'/usr/bin/chromium'),args:['--no-sandbox']});
 try{
 const page=await browser.newPage({serviceWorkers:'block'}),archives=new Map(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://raw.githubusercontent.com/**',r=>r.fulfill({json:[]}));
 await page.route(api+'/**',r=>{
  const q=r.request(),p=new URL(q.url()).pathname,headers={'access-control-allow-origin':origin,'access-control-allow-headers':'Authorization, Content-Type','access-control-allow-methods':'GET, POST, OPTIONS'};
  const reply=(status,json)=>r.fulfill({status,headers,json});
  if(q.method()==='OPTIONS')return r.fulfill({status:204,headers,body:''});
  if(q.headers().authorization!=='Rumbo '+Buffer.from(password).toString('base64'))return reply(401,{});
  if(p==='/notes')return reply(200,{notes:[]});
  if(p==='/modules'&&q.method()==='POST'){const v=q.postDataJSON();if(archives.has(v.id))return reply(409,{});archives.set(v.id,v);return reply(201,{saved:true,id:v.id});}
  if(p==='/modules')return reply(200,{versions:[...archives.values()].map(({id,count,createdAt})=>({id,count,createdAt})),cursor:null});
  const m=p.match(/^\/modules\/([a-f0-9]{64})$/);if(m&&archives.has(m[1]))return reply(200,{snapshot:archives.get(m[1])});
  return reply(404,{});
 });
 await page.goto(origin+'/#copias-rumbo');
 await page.locator('#rumbo-access-open').click();
 await page.locator('#rumbo-access-password').fill(password);
 await page.locator('#rumbo-access-submit').click();
 await page.locator('#rumbo-access-dialog').waitFor({state:'hidden'});
 const sample={version:1,salt:Buffer.alloc(16,3).toString('base64'),iv:Buffer.alloc(12,4).toString('base64'),cipher:Buffer.alloc(32,5).toString('base64')};
 await page.evaluate(v=>{localStorage.setItem('rumbo-observatorio-encrypted-v1',JSON.stringify(v));const {version,...rest}=v;localStorage.setItem('rumbo-mi-espacio-draft-v1',JSON.stringify({format:2,...rest}));localStorage.setItem('rumbo-observatorio-device-v1','NEVER_EXPORT_DEVICE_MARKER');window.RumboStudyStore.write('estudio:general','APUNTE SINTETICO PRIVADO');window.dispatchEvent(new Event('rumbo:observatory-saved'));},sample);
 const panel=page.locator('#copias-rumbo section').filter({has:page.getByRole('heading',{name:'Copias automáticas de módulos',exact:true})});
 await panel.getByRole('button',{name:'Crear copia ahora'}).click({timeout:60000});
 await panel.getByRole('status').getByText(/Copia cifrada verificada de/).waitFor({timeout:60000});
 const latest=[...archives.values()].at(-1);assert.ok(latest);
 const data=await page.evaluate(async({v,password})=>{const b=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)),m=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']),key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b(v.salt),iterations:310000,hash:'SHA-256'},m,{name:'AES-GCM',length:256},false,['decrypt']);return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b(v.iv)},key,b(v.cipher))));},{v:latest,password});
 assert.equal(data.modules['rumbo-replica-v1'].notes['estudio:general'],'APUNTE SINTETICO PRIVADO');
 assert.deepEqual(data.modules['rumbo-observatorio-encrypted-v1'],sample);
 const {version,...rest}=sample;assert.deepEqual(data.modules['rumbo-mi-espacio-draft-v1'],{format:2,...rest});
 assert.ok(!JSON.stringify(data).includes('NEVER_EXPORT_DEVICE_MARKER'));
 assert.ok(!JSON.stringify(latest).includes('APUNTE SINTETICO PRIVADO'));
 assert.deepEqual(errors,[]);
 console.log('PASS: encrypted module archive includes study notes, vault envelope and draft; excludes device marker.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
