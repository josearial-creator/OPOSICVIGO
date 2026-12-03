const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:8086',api='https://rumbo-entrenador.jose-arial.workers.dev';
const password='clave-demo-modulos-cifrados-de-32-caracteres',auth='Rumbo '+Buffer.from(password).toString('base64');
const KEY='rumbo-asistente-v1',BASE='rumbo-modulos-sync-base-v1';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH==='bundled'?undefined:(process.env.CHROMIUM_PATH||'/usr/bin/chromium'),args:['--no-sandbox']});
 const archives=new Map(),errors=[];
 try{
  async function prepare(width){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://raw.githubusercontent.com/**',r=>r.fulfill({json:[]}));
   await page.route(api+'/**',r=>{
    const req=r.request(),path=new URL(req.url()).pathname,headers={'access-control-allow-origin':origin,'access-control-allow-headers':'Authorization, Content-Type','access-control-allow-methods':'GET, POST, PUT, DELETE, OPTIONS'};
    const reply=(status,json)=>r.fulfill({status,headers,json});
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers,body:''});
    if(req.headers().authorization!==auth)return reply(401,{error:'No autorizado'});
    if(path==='/notes'&&req.method()==='GET')return reply(200,{notes:[]});
    if(path==='/modules'&&req.method()==='GET')return reply(200,{versions:[...archives.values()].map(({id,count,createdAt})=>({id,count,createdAt})),cursor:null});
    if(path==='/modules'&&req.method()==='POST'){const s=req.postDataJSON();if(archives.has(s.id))return reply(409,{error:'Conflicto'});archives.set(s.id,s);return reply(201,{saved:true,id:s.id});}
    const m=path.match(/^\/modules\/([a-f0-9]{64})$/);
    if(m&&archives.has(m[1]))return reply(200,{snapshot:archives.get(m[1])});
    if(['/history','/evolution'].includes(path)&&req.method()==='GET')return reply(200,{versions:[],cursor:null});
    return reply(404,{error:'No encontrado'});
   });
   await page.goto(origin+'/#mi-dia');
   await page.locator('#rumbo-access-open').click();
   await page.locator('#rumbo-access-password').fill(password);
   await page.locator('#rumbo-access-submit').click();
   await page.locator('#rumbo-access-dialog').waitFor({state:'hidden'});
   return page;
  }
  async function add(p,title){
   await p.locator('#assistant-capture input').fill(title);
   await p.locator('#assistant-capture button').click();
   await p.evaluate(()=>document.activeElement?.blur());
  }
  async function has(p,title){await p.waitForFunction(({KEY,title})=>JSON.parse(localStorage.getItem(KEY)||'{"items":[]}').items.some(x=>x.text===title),{KEY,title},{timeout:65000});}
  const pc=await prepare(1280);
  await add(pc,'TAREA SINTETICA PC');
  await pc.waitForFunction(BASE=>!!localStorage.getItem(BASE),BASE,{timeout:65000});
  const mobile=await prepare(390);
  await mobile.evaluate(()=>document.activeElement?.blur());
  await has(mobile,'TAREA SINTETICA PC');
  await mobile.waitForFunction(BASE=>!!localStorage.getItem(BASE),BASE,{timeout:65000});
  await add(mobile,'TAREA SINTETICA MOVIL');
  try{await has(pc,'TAREA SINTETICA MOVIL');}catch(e){for(const [name,p] of [['PC',pc],['MOVIL',mobile]])console.log(name,await p.evaluate(({KEY,BASE})=>({status:[...document.querySelectorAll('#copias-rumbo [role=status]')].map(x=>x.textContent),base:localStorage.getItem(BASE),items:JSON.parse(localStorage.getItem(KEY)||'{"items":[]}').items.map(x=>x.text),visible:!document.hidden,active:document.activeElement?.tagName}),{KEY,BASE}));throw e;}
  assert.equal(await pc.evaluate(KEY=>JSON.parse(localStorage.getItem(KEY)).items.filter(x=>x.text==='TAREA SINTETICA PC').length,KEY),1);
  assert.equal(JSON.stringify([...archives.values()]).includes('TAREA SINTETICA'),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: dos navegadores, recuperación automática, cambios bidireccionales, sin duplicados, archivos cifrados.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
