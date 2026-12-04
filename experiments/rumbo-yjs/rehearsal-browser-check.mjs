import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium,devices} from '../../tests/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const bundle=await readFile(new URL('./rehearsal.bundle.mjs',import.meta.url));
const server=createServer((req,res)=>{
 if(req.url==='/rehearsal.bundle.mjs'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(bundle);return;}
 if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><meta charset="utf-8"><section id="copias-rumbo"></section><script type="module" src="/rehearsal.bundle.mjs"></script>');return;}
 res.writeHead(404);res.end();
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch();
 const url='http://127.0.0.1:'+server.address().port+'/';
 const pc=await browser.newContext({acceptDownloads:true});
 const mobile=await browser.newContext({...devices['iPhone 13']});
 const a=await pc.newPage(),b=await mobile.newPage();
 const raw=JSON.stringify({version:1,entries:[{id:'sample',kind:'quick',date:'2026-01-01',title:'Synthetic',payload:{text:'Sample'}}]});
 await a.addInitScript(raw=>localStorage.setItem('rumbo-historial-importado-v1',raw),raw);
 const forbidden=[];
 for(const p of [a,b])await p.route('**/*',route=>{if(new URL(route.request().url()).origin!==new URL(url).origin){forbidden.push(route.request().url());return route.abort();}return route.continue();});
 await a.goto(url);await b.goto(url);
 const pass='synthetic-recovery-browser-password';
 await a.locator('#rumbo-local-rehearsal form').first().locator('input[type=password]').fill(pass);
 await a.getByRole('button',{name:'Crear y verificar copia local'}).click();
 await a.getByText('Copia local reabierta y verificada:',{exact:false}).waitFor();
 const [download]=await Promise.all([a.waitForEvent('download'),a.getByRole('button',{name:'Descargar archivo de recuperación'}).click()]);
 const bytes=await readFile(await download.path());
 assert.ok(!bytes.toString().includes('Sample'));
 await b.locator('input[type=file]').setInputFiles({name:'recovery.json',mimeType:'application/json',buffer:bytes});
 await b.getByLabel('Frase de recuperación').fill(pass);
 await b.getByRole('button',{name:'Verificar archivo sin restaurar'}).click();
 await b.getByText('Archivo cifrado válido:',{exact:false}).waitFor();
 assert.equal(await a.evaluate(()=>localStorage.getItem('rumbo-historial-importado-v1')),raw);
 assert.equal(await b.evaluate(()=>localStorage.getItem('rumbo-historial-importado-v1')),null);
 assert.deepEqual(forbidden,[]);
 console.log('PASS browser recovery UI: portable encrypted file, separate mobile context, originals unchanged, no external traffic');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
