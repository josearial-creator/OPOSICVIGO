import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium,devices} from '../../tests/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const bundle=await readFile(new URL('../../.pages-output/rumbo/private-sync/production-task-entry.js',import.meta.url));
const assistantJs=await readFile(new URL('../../.pages-output/rumbo/asistente.js',import.meta.url));
const routinesJs=await readFile(new URL('../../.pages-output/rumbo/rutinas-hoy.js',import.meta.url));
const organizationJs=await readFile(new URL('../../.pages-output/rumbo/organizacion.js',import.meta.url));
const html=await readFile(new URL('../../.pages-output/rumbo/index.html',import.meta.url),'utf8');
assert.ok(html.includes('type="module" src="private-sync/production-task-entry.js"'));
const server=createServer((req,res)=>{
 if(req.url==='/rutinas-hoy.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(routinesJs);}
 if(req.url==='/organizacion.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(organizationJs);}
 if(req.url==='/asistente.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(assistantJs);}
 if(req.url==='/real'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><meta charset="utf-8"><section id="mi-dia"></section><section id="productividad"></section><section id="proyectos"></section><section id="metricas-personales"></section><section id="copias-rumbo"></section><button id="need-stop">Parada</button><dialog id="assistant-stop-dialog"><input id="stop-current"><input id="stop-next"><button id="stop-park">Aparcar</button><button id="stop-done">Hecha</button><button id="stop-close">Cerrar</button></dialog><script>window.RumboSession={available:()=>true,subscribe:()=>()=>{}};</script><script defer src="/asistente.js"></script><script defer src="/organizacion.js"></script><script defer src="/rutinas-hoy.js"></script><script type="module" src="/entry.js"></script>');}
 if(req.url==='/entry.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(bundle);}
 if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><meta charset="utf-8"><section id="copias-rumbo"></section><script>window.RumboSession={available:()=>true,subscribe:()=>()=>{}};</script><script type="module" src="/entry.js"></script>');}
 res.writeHead(404);res.end();
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch();
 const url='http://127.0.0.1:'+server.address().port+'/';
 const context=await browser.newContext({...devices['iPhone 13']});
 const page=await context.newPage(),external=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin!==new URL(url).origin){external.push(route.request().url());return route.abort();}return route.continue();});
 await page.goto(url);
 const raw=JSON.stringify({version:1,items:[{id:'sample',text:'Fictitious task'}],sessions:[],priorityIds:['sample']});
 await page.evaluate(raw=>localStorage.setItem('rumbo-asistente-v1',raw),raw);
 const vault='ab'.repeat(16),code='R1-'+'cd'.repeat(32);
 await page.getByLabel('Identificador del almacén privado',{exact:true}).fill(vault);
 await page.getByLabel('Código de recuperación',{exact:true}).fill(code);
 await page.getByLabel('Confirmar código de recuperación',{exact:true}).fill(code);
 await page.getByRole('button',{name:'Vincular localmente'}).click();
 await page.getByText('Captura cifrada en cola local. Envío desactivado.',{exact:true}).waitFor();
 assert.equal(await page.getByLabel('Código de recuperación',{exact:true}).inputValue(),'');
 assert.equal(await page.evaluate(()=>localStorage.getItem('rumbo-production-local-vault-v1')),vault);
 assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('R1-')),false);
 await page.reload();
 await page.getByText('Captura cifrada en cola local. Envío desactivado.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('rumbo-asistente-v1')),raw);
 assert.deepEqual(external,[]);
 console.log('PASS binding browser UI: mobile Chromium, confirmed local device, reload, unchanged originals, no external traffic');
 const realContext=await browser.newContext({...devices['iPhone 13']});
 const real=await realContext.newPage(),realExternal=[],errors=[];
 real.on('pageerror',e=>errors.push(e.message));
 await real.route('**/*',route=>{if(new URL(route.request().url()).origin!==new URL(url).origin){realExternal.push(route.request().url());return route.abort();}return route.continue();});
 await real.goto(url+'real');
 await real.getByLabel('Identificador del almacén privado',{exact:true}).fill(vault);
 await real.getByLabel('Código de recuperación',{exact:true}).fill(code);
 await real.getByLabel('Confirmar código de recuperación',{exact:true}).fill(code);
 await real.getByRole('button',{name:'Vincular localmente'}).click();
 const saved=()=>real.evaluate(()=>JSON.parse(localStorage.getItem('rumbo-asistente-v1')));
 await real.getByText('Captura cifrada en cola local. Envío desactivado.',{exact:true}).waitFor();
 await real.locator('#assistant-capture input[name=text]').fill('Tarea ficticia de integración');
 await real.locator('#assistant-capture button').click();
 await real.waitForFunction(()=>{const s=JSON.parse(localStorage.getItem('rumbo-asistente-v1'));return s?.items?.length===1&&s.privateTaskSync?.heads?.length===1&&s.privateSessionSync?.heads?.length===0;});
 const before=await saved(),head=before.privateTaskSync.heads[0].revisionId;
 await real.reload();
 await real.getByText('Captura cifrada en cola local. Envío desactivado.',{exact:true}).waitFor();
 assert.deepEqual(await saved(),before);
 await real.locator('#assistant-step-input').fill('Borrador sin guardar');
 const rejected=await real.evaluate(()=>{
  const raw=localStorage.getItem('rumbo-asistente-v1'),s=JSON.parse(raw);
  return window.RumboAssistant.applySyncedTasks(raw,[],[],s.privateTaskSync);
 });
 assert.equal(rejected,false);assert.deepEqual(await saved(),before);
 await real.locator('#assistant-step-input').fill('Siguiente paso ficticio');
 await real.locator('#assistant-step-save').click();
 await real.waitForFunction(old=>{const s=JSON.parse(localStorage.getItem('rumbo-asistente-v1'));return s.items[0]?.nextStep==='Siguiente paso ficticio'&&s.privateTaskSync?.heads?.[0]?.revisionId!==old;},head);
 const edited=await saved();assert.equal(edited.privateTaskSync.heads[0].recordId,before.privateTaskSync.heads[0].recordId);
 assert.deepEqual(edited.sessions,before.sessions);assert.deepEqual(realExternal,[]);assert.deepEqual(errors,[]);
 await real.locator('#assistant-manual [name=title]').fill('Sesion ficticia');
 await real.locator('#assistant-manual [name=area]').selectOption('Estudio y oposiciones');
 await real.locator('#assistant-manual [name=mins]').fill('5');
 await real.locator('#assistant-manual button').click();
 await real.waitForFunction(()=>{const s=JSON.parse(localStorage.getItem('rumbo-asistente-v1'));return s.sessions?.length===1&&s.privateSessionSync?.heads?.length===1;});
 const withSession=await saved();
 assert.deepEqual(withSession.items,edited.items);
 assert.equal(withSession.timer,edited.timer);
 await real.reload();
 await real.getByText('Captura cifrada en cola local. Envío desactivado.',{exact:true}).waitFor();
 assert.deepEqual(await saved(),withSession);
 await real.evaluate(()=>{window.orgSaved=[];window.addEventListener('rumbo:organization-saved',()=>window.orgSaved.push(JSON.parse(localStorage.getItem('rumbo-organizacion-v1'))));});
 await real.locator('#org-daily-review summary').click();
 await real.locator('#org-review-form [name=achieved]').fill('Revision ficticia');
 await real.locator('#org-review-form button').click();
 await real.locator('#org-week-plan summary').click();
 await real.locator('#org-week-form [name=focus]').fill('Plan ficticio');
 await real.locator('#org-week-form button').click();
 await real.waitForFunction(()=>{const s=JSON.parse(localStorage.getItem('rumbo-organizacion-v1'));return s?.privateOrganizationSync?.reviews?.heads?.length===1&&s?.privateOrganizationSync?.plans?.heads?.length===1;});
 const savedOrg=await real.evaluate(()=>window.orgSaved);
 assert.equal(savedOrg.length,2);
 assert.equal(savedOrg[0].reviews[0].achieved,'Revision ficticia');
 assert.equal(savedOrg[1].plans[0].focus,'Plan ficticio');
 assert.deepEqual(realExternal,[]);assert.deepEqual(errors,[]);
 await real.locator('[data-routine="estudiar"]').check();
 await real.waitForFunction(()=>{const s=JSON.parse(localStorage.getItem('rumbo-rutinas-hoy-v1'));return s?.privateRoutineSync?.heads?.length===1&&Object.values(s.days).some(d=>d.routines.includes('estudiar'));});
 const routineBefore=await real.evaluate(()=>localStorage.getItem('rumbo-rutinas-hoy-v1'));
 await real.reload();
 await real.getByText('Captura cifrada en cola local. Envío desactivado.',{exact:true}).waitFor();
 assert.equal(await real.evaluate(()=>localStorage.getItem('rumbo-rutinas-hoy-v1')),routineBefore);
 assert.equal(await real.locator('[data-routine="estudiar"]').isChecked(),true);
 assert.deepEqual(realExternal,[]);assert.deepEqual(errors,[]);
 await realContext.close();
 console.log('PASS real assistant UI: saved task, durable revision checkpoint, reload, draft protection and offline edit');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
