import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium,devices} from '../../tests/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const bundle=await readFile(new URL('../../.pages-output/rumbo/private-sync/production-task-entry.js',import.meta.url));
const html=await readFile(new URL('../../.pages-output/rumbo/index.html',import.meta.url),'utf8');
assert.ok(html.includes('type="module" src="private-sync/production-task-entry.js"'));
const server=createServer((req,res)=>{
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
}finally{await browser?.close();await new Promise(r=>server.close(r));}
