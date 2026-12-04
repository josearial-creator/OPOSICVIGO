import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {openRuntime} from './runtime.mjs';
import {newKeyMetadata} from './keys.mjs';
import {initialize,handle,authorized} from './relay-core.mjs';
function environment(){
 const win=new EventTarget(),document=new EventTarget();document.hidden=false;
 const held=new Set(),timers=new Map();let id=0;
 Object.assign(win,{document,indexedDB:globalThis.indexedDB,navigator:{onLine:true,locks:{async request(name,options,callback){if(held.has(name))return callback(null);held.add(name);try{return await callback({name});}finally{held.delete(name);}}}},setTimeout(fn){timers.set(++id,{fn,repeat:false});return id;},clearTimeout(i){timers.delete(i);},setInterval(fn){timers.set(++id,{fn,repeat:true});return id;},clearInterval(i){timers.delete(i);}});
 async function tick(repeat=false){for(const [i,t] of [...timers])if(t.repeat===repeat){if(!t.repeat)timers.delete(i);t.fn();}}
 return {win,document,tick,held,timers};
}
async function fixture(){
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...params){const statement=db.prepare(q);if(/^SELECT/i.test(q)){const rows=statement.all(...params);return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0];}};}statement.run(...params);return {};}};
 initialize(sql);
 const token='synthetic-runtime-relay-token-not-real';
 const fetcher=async(url,options)=>{const req=new Request(url,options);return await authorized(req,token)?handle(req,sql):new Response(null,{status:401});};
 const common={passphrase:'synthetic runtime encryption passphrase',metadata:newKeyMetadata(),token,endpoint:'https://example.invalid/updates',fetcher};
 const runtimes=[];
 async function open(name,e,overrides={}){const runtime=await openRuntime({...common,name,win:e.win,...overrides});runtimes.push(runtime);return runtime;}
 return {open,async close(){for(const runtime of runtimes.reverse())await runtime.close();db.close();}};
}
async function until(predicate){for(let i=0;i<500;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('Runtime did not reach expected state');}
test('integrated runtime automatically transfers saved tasks and persists offline changes',async()=>{
 const f=await fixture(),pcEnv=environment(),mobileEnv=environment(),pcStatus=[],mobileStatus=[];
 try{
  const pc=await f.open('runtime-synthetic-pc',pcEnv,{onStatus:s=>pcStatus.push(s)});
  const mobile=await f.open('runtime-synthetic-mobile',mobileEnv,{onStatus:s=>mobileStatus.push(s)});
  await pc.save(d=>d.getMap('tasks').set('a','PC ficticio'));
  await pcEnv.tick();await until(()=>pcStatus.at(-1)==='verified');
  await mobileEnv.tick();await until(()=>mobileStatus.at(-1)==='verified');
  assert.equal(mobile.doc.getMap('tasks').get('a'),'PC ficticio');
  mobileEnv.win.navigator.onLine=false;
  await mobile.save(d=>d.getMap('tasks').set('b','Móvil sin conexión'));
  await mobile.close();
  const recovered=await f.open('runtime-synthetic-mobile',mobileEnv,{onStatus:s=>mobileStatus.push(s)});
  assert.equal(recovered.doc.getMap('tasks').get('b'),'Móvil sin conexión');
  mobileStatus.length=0;mobileEnv.win.navigator.onLine=true;mobileEnv.win.dispatchEvent(new Event('online'));
  await mobileEnv.tick();await until(()=>mobileStatus.at(-1)==='verified');
  pcStatus.length=0;await pcEnv.tick(true);await pcEnv.tick();await until(()=>pcStatus.at(-1)==='verified');
  assert.deepEqual(pc.doc.getMap('tasks').toJSON(),recovered.doc.getMap('tasks').toJSON());
 }finally{await f.close();}
});
test('second tab cannot open the same local database; closing releases its lock',async()=>{
 const f=await fixture(),env=environment();env.win.navigator.onLine=false;
 try{
  const first=await f.open('runtime-synthetic-exclusive',env);
  await first.save(d=>d.getMap('tasks').set('a','Conservar'));
  await assert.rejects(f.open('runtime-synthetic-exclusive',env),/already open/);
  assert.equal(env.held.size,1);
  await first.close();assert.equal(env.held.size,0);
  const reopened=await f.open('runtime-synthetic-exclusive',env);
  assert.equal(reopened.doc.getMap('tasks').get('a'),'Conservar');
  await reopened.close();assert.equal(env.held.size,0);assert.equal(env.timers.size,0);
 }finally{await f.close();}
});

test('local-only migration never contacts network and persists across reopening',async()=>{
 const env=environment(),metadata=newKeyMetadata(),options={name:'local-only-migration-test',passphrase:'synthetic local migration passphrase',metadata,localOnly:true,win:env.win,fetcher:()=>{throw Error('Network forbidden');}};
 let runtime=await openRuntime(options);
 try{await runtime.save(d=>d.getMap('archive').set('note','synthetic local record'));assert.equal(env.timers.size,0);await runtime.close();runtime=await openRuntime(options);assert.equal(runtime.doc.getMap('archive').get('note'),'synthetic local record');assert.equal(env.timers.size,0);}finally{await runtime.close();}
});

test('rehearsal preserves malformed original data without allowing cutover',async()=>{
 const {rehearseMigration}=await import('./local-rehearsal.mjs');
 const env=environment(),raw='not valid JSON',storage={getItem:k=>k==='rumbo-asistente-v1'?raw:null};
 const options={storage,passphrase:'synthetic rehearsal passphrase',win:env.win,name:'synthetic-rehearsal-blocked',metadata:newKeyMetadata()};
 const result=await rehearseMigration(options);
 assert.equal(result.verifiedReopen,true);assert.equal(result.sourceUnchanged,true);assert.equal(result.readyForCutover,false);
 assert.equal(result.report[0].status,'blocked');assert.equal(result.inventory.length,1);assert.equal(storage.getItem('rumbo-asistente-v1'),raw);
 await assert.rejects(rehearseMigration(options),/already contains/);
});
test('rehearsal verifies existing personal-store shape without modifying the source',async()=>{
 const {rehearseMigration}=await import('./local-rehearsal.mjs');
 const env=environment(),raw=JSON.stringify({version:1,entries:[{id:'fake',kind:'quick',date:'2026-01-01',title:'Synthetic',payload:{text:'Test'}}]});
 const result=await rehearseMigration({storage:{getItem:k=>k==='rumbo-historial-importado-v1'?raw:null},passphrase:'synthetic rehearsal passphrase',win:env.win,name:'synthetic-rehearsal-history'});
 assert.equal(result.verifiedReopen,true);assert.equal(result.sourceUnchanged,true);assert.equal(result.report[0].status,'prepared');assert.equal(result.readyForCutover,false);assert.equal(env.timers.size,0);
});
