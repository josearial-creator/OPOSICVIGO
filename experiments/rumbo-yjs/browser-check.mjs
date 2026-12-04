import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {chromium,devices} from '../../tests/node_modules/playwright/index.mjs';
import {initialize,handle,authorized} from './relay-core.mjs';
import assert from 'node:assert/strict';
const root=dirname(fileURLToPath(import.meta.url)),db=new DatabaseSync(':memory:');
const sql={exec(q,...params){const statement=db.prepare(q);if(/^SELECT/i.test(q)){const rows=statement.all(...params);return {toArray:()=>rows,one:()=>rows[0]};}statement.run(...params);return {};}};
initialize(sql);
const server=createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname==='/updates'){
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const request=new Request(u,{method:req.method,headers:req.headers,...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})});
  const response=await authorized(request,'synthetic-browser-token-not-production')?await handle(request,sql):new Response(null,{status:401});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
 }
 if(!['/browser.html','/browser.bundle.mjs'].includes(u.pathname)){res.writeHead(404);res.end();return;}
 let data=await readFile(resolve(root,u.pathname.slice(1)),'utf8');
 if(u.pathname==='/browser.html')data=data.replace('./browser.mjs','./browser.bundle.mjs');
 res.writeHead(200,{'Content-Type':extname(u.pathname)==='.html'?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store'});res.end(data);
 }catch(e){res.writeHead(500);res.end('Synthetic server error');console.error(e.message);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/browser.html';
let browser;
try{
 browser=await chromium.launch({headless:true});
 const pcContext=await browser.newContext(),mobileContext=await browser.newContext({...devices['iPhone 13']});
 const pc=await pcContext.newPage(),mobile=await mobileContext.newPage();
 for(const p of [pc,mobile]){p.on('pageerror',e=>console.error('Browser error:',e.message));await p.goto(p===pc?url+'?seed=synthetic':url);await p.locator('#task').waitFor();await p.waitForFunction(()=>!document.querySelector('#task').disabled);}
 for(const p of [pc,mobile]){
  await p.locator('#tasks').getByText('Tarea anterior migrada').waitFor({timeout:45000});
  await p.locator('#entries').getByText('Anotación anterior migrada').waitFor({timeout:45000});
 }
 await mobile.locator('#tasks').getByText('Tarea anterior migrada').locator('input').check();
 await pc.waitForFunction(()=>[...document.querySelectorAll('#tasks label')].some(l=>l.textContent.includes('Tarea anterior migrada')&&l.querySelector('input').checked),{},{timeout:45000});
 await pc.locator('#task').fill('Tarea ficticia PC');await pc.locator('#task-form button').click();
 await mobile.locator('#tasks').getByText('Tarea ficticia PC').waitFor({timeout:45000});
 await mobileContext.setOffline(true);
 await mobile.locator('#diary').fill('Anotación ficticia móvil');await mobile.locator('#diary-form button').click();
 await mobile.locator('#status').getByText('Guardado local confirmado').waitFor();
 await mobile.locator('#close').click();await mobile.locator('#status').getByText('Laboratorio cerrado').waitFor();
 await mobileContext.setOffline(false);await mobile.reload();
 await mobile.locator('#entries').getByText('Anotación ficticia móvil').waitFor();
 await pc.locator('#entries').getByText('Anotación ficticia móvil').waitFor({timeout:45000});
 assert.equal(await mobile.locator('#entries').getByText('Anotación anterior migrada').count(),1);
 assert.equal(await mobile.locator('#tasks').getByText('Tarea anterior migrada').count(),1);
 const second=await pcContext.newPage();await second.goto(url);await second.locator('#status').getByText(/already open/).waitFor();
 assert.ok(db.prepare('SELECT COUNT(*) AS n FROM updates').get().n>0);
 console.log('Browser checks passed: automatic bidirectional synchronization, offline recovery, exclusive tab');
}finally{await browser?.close();await new Promise(r=>server.close(r));db.close();}
