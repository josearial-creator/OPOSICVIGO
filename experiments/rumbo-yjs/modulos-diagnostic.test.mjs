import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import * as recordDiagnostic from './reconcile-records.mjs';
const originalSource=await readFile(new URL('../../docs/rumbo/modulos-nube.js',import.meta.url),'utf8');
assert.ok(originalSource.includes("await import('./reconcile-records.mjs')"));
const source=originalSource.replace("await import('./reconcile-records.mjs')",'await loadRecordDiagnostic()');
const K=['rumbo-asistente-v1','rumbo-organizacion-v1','rumbo-rutinas-hoy-v1','rumbo-mi-camino-v1'];
const assistant={version:1,items:[],sessions:[],priorityIds:[]};
const org={version:1,projects:[],reviews:[],plans:[],parks:[]};
const days={version:1,days:{}};
async function fixture({mutate=false,damage=false,history=false,recover=false,cancel=false,appears=false,records=false,invalidPlan=false}={}){
 const pass='synthetic only',enc=new TextEncoder(),plain=JSON.stringify({version:1,modules:{[K[0]]:assistant,[K[1]]:org,[K[2]]:days}});
 const id=Buffer.from(await webcrypto.subtle.digest('SHA-256',enc.encode(plain))).toString('hex');
 const salt=webcrypto.getRandomValues(new Uint8Array(16)),iv=webcrypto.getRandomValues(new Uint8Array(12));
 const master=await webcrypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
 const key=await webcrypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},master,{name:'AES-GCM',length:256},false,['encrypt']);
 const cipher=Buffer.from(await webcrypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(plain)));
 if(damage)cipher[0]^=1;
 const snapshot={id,version:1,count:3,salt:Buffer.from(salt).toString('base64'),iv:Buffer.from(iv).toString('base64'),cipher:cipher.toString('base64')};
 const local=new Map([[K[0],JSON.stringify({items:[],priorityIds:[],sessions:[],version:1})],[K[1],JSON.stringify({...org,plans:invalidPlan?[{id:'new'}]:[{week:'2026-11-30',focus:'synthetic'}]})],[K[3],JSON.stringify(days)]]);
 const actions=[],writes=[];let confirmed=0;const initial=new Map(local),status={},items=[],buttons=[{},{},{},{},{}],list={replaceChildren(){items.length=0;},append(x){items.push(x.textContent);}};
 const panel={querySelector:s=>s==='p'?status:list,querySelectorAll:()=>buttons};
 let enabled=false;const requests=[];
 const context={window:{RumboSession:{available:()=>enabled,use:()=>pass,subscribe(){}},addEventListener(){}},document:{getElementById:()=>({append(){}}),createElement:t=>t==='section'?panel:t==='li'?{append(b){actions.push(b);}}:{},addEventListener(){}},navigator:{onLine:true},localStorage:{getItem:k=>local.get(k)??null,setItem(k,v){assert.ok(recover&&!cancel&&!appears);writes.push(k);local.set(k,v);}},confirm(){confirmed++;return !cancel;},crypto:webcrypto,TextEncoder,TextDecoder,AbortSignal,btoa,atob,setInterval(){},setTimeout,fetch:async(url,init)=>{requests.push(init.method);assert.equal(init.method,'GET');if(url.endsWith('/'+id)){if(appears&&requests.length===3)local.set(K[2],JSON.stringify({...days,days:{new:true}}));if(mutate)local.set(K[3],JSON.stringify({version:1,days:{changed:true}}));return {ok:true,json:async()=>({snapshot})};}return {ok:true,json:async()=>({versions:[{id,createdAt:'2026-01-01T00:00:00Z'}],cursor:null})};}};
 context.loadRecordDiagnostic=async()=>recordDiagnostic;runInNewContext(source,context);enabled=true;const button=buttons[records?4:history?3:2];button.onclick();
 for(let i=0;i<200&&button.disabled;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(button.disabled,false);assert.deepEqual(requests,['GET','GET']);
 if(!mutate)assert.deepEqual(local,initial);
 if(recover){assert.equal(actions.length,1);await actions[0].onclick();assert.equal(confirmed,1);assert.deepEqual(writes,cancel||appears?[]:[K[2]]);assert.deepEqual(requests,cancel?['GET','GET']:['GET','GET','GET']);if(!cancel&&!appears)assert.equal(local.get(K[2]),JSON.stringify(days));for(const [k,v] of initial)assert.equal(local.get(k),v);}
 return {items,status:status.textContent};
}
test('comparison distinguishes equal, changed, local and remote without writes',async()=>{const r=await fixture();assert.match(r.items[0],/Contenido idéntico/);assert.match(r.items[1],/Contenido diferente/);assert.match(r.items[2],/Solo en la última copia remota/);assert.match(r.items[3],/Solo local/);assert.match(r.items[4],/Ausente en ambas/);assert.equal(r.items.length,8);});
test('comparison rejects concurrent local changes',async()=>{const r=await fixture({mutate:true});assert.equal(r.items.length,0);assert.match(r.status,/cambiaron durante la consulta/);});
test('comparison rejects damaged encrypted copy',async()=>{const r=await fixture({damage:true});assert.equal(r.items.length,0);assert.match(r.status,/Copia pendiente/);});

test('historical scan identifies missing module without writes',async()=>{const r=await fixture({history:true});assert.match(r.items[0],/Rutinas: Existe en una copia histórica/);assert.match(r.status,/1 de 1/);assert.match(r.status,/Revisión completa/);});
test('historical scan reports corrupt snapshot as incomplete',async()=>{const r=await fixture({history:true,damage:true});assert.match(r.status,/0 de 1/);assert.match(r.status,/Revisión parcial/);assert.ok(r.items.every(x=>x.includes('revisión incompleta')));});

test('selective recovery writes only the absent chosen module',async()=>{const r=await fixture({history:true,recover:true});assert.match(r.status,/recuperado y verificado/);});
test('cancelled recovery writes nothing',async()=>{await fixture({history:true,recover:true,cancel:true});});
test('recovery refuses a module that appeared during retrieval',async()=>{const r=await fixture({history:true,recover:true,appears:true});assert.match(r.status,/apareció durante la recuperación/);});

test('individual record diagnosis uses verified remote copy without writes',async()=>{const r=await fixture({records:true});assert.match(r.status,/Diagnóstico por registro/);assert.match(r.items.find(x=>x.startsWith('Planes semanales:')),/1 solo locales/);assert.equal(r.items.length,6);});

test('individual diagnosis rejects a plan missing its logical week identifier',async()=>{const r=await fixture({records:true,invalidPlan:true});assert.equal(r.items.length,0);assert.match(r.status,/Invalid or duplicate identifier/);});
