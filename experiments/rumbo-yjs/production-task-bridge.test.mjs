import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {createDeviceIdentity} from './device-identity.mjs';
import {createBrowserKeyStore} from './browser-key-store.mjs';
import {openProductionSession} from './production-session.mjs';
import {attachTaskBridge,syncTaskRecords} from './production-task-bridge.mjs';
import {createDeviceChallenge} from './device-identity.mjs';
import {envelopeId} from './revision-envelope.mjs';
import {openOutbox,pending} from './revision-outbox.mjs';
import {readFile} from 'node:fs/promises';
const key='rumbo-asistente-v1',vaultId='ab'.repeat(16);
test('real assistant event queues encrypted capture, retries after reopen without duplicates',async()=>{
 const source=await readFile(new URL('../../docs/rumbo/asistente.js',import.meta.url),'utf8');
 assert.match(source,/localStorage\.setItem\(KEY,raw\);savedRaw=raw;\s*window\.dispatchEvent\(new Event\('rumbo:assistant-changed'\)\)/);
 const indexedDB=new IDBFactory(),identity=await createDeviceIdentity(crypto);
 const encryptionKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 await createBrowserKeyStore(indexedDB,vaultId,identity.deviceId,'production').save({key:encryptionKey,fingerprint:'12'.repeat(8),confirmed:true});
 const options={indexedDB,identity,vaultId,baseUrl:'https://rumbo-private-sync.jose-arial.workers.dev',crypto,online:()=>false,fetcher:()=>{throw Error('Network forbidden');}};
 const win=new EventTarget(),statuses=[];
 let raw=JSON.stringify({version:1,items:[{id:'a',text:'fictional'}],sessions:[],priorityIds:['a'],energy:'media'});
 const storage={getItem:k=>k===key?raw:null},legacySession={available:()=>true};
 let session=await openProductionSession(options);
 const connect=()=>attachTaskBridge({win,storage,session,deviceId:identity.deviceId,legacySession,onStatus:s=>statuses.push(s)});
 let bridge=connect();
 win.dispatchEvent(new Event('rumbo:assistant-changed'));await bridge.ready();
 assert.equal(statuses.at(-1).state,'queued');
 await bridge.close();await session.close();
 const db=await openOutbox(indexedDB,'rumbo-outbox-production-v1-'+vaultId+'-'+identity.deviceId,'production');
 try{
  const before=await pending(db);assert.equal(before.length,2);
  session=await openProductionSession(options);bridge=connect();
  await bridge.capture();assert.deepEqual((await pending(db)).map(x=>x.id),before.map(x=>x.id));
  raw=JSON.stringify({version:1,items:[{id:'a',text:'x'.repeat(66000)}],sessions:[]});const original=raw;
  win.dispatchEvent(new Event('rumbo:assistant-changed'));await bridge.ready();
  assert.equal(statuses.at(-1).reason,'size');assert.equal(raw,original);assert.equal((await pending(db)).length,2);
 }finally{await bridge.close();await session.close();db.close();}
});

test('integrated task bridge transfers offline edits, completion and deletion between encrypted sessions and preserves conflicts',async()=>{
 const keyMaterial=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const rows=[],devices=new Map();
 let online=false,calls=0;
 const fetcher=async(url,init)=>{
  calls++;assert.equal(new URL(url).origin,'https://rumbo-private-sync.jose-arial.workers.dev');
  const u=new URL(url),p=u.pathname;
  if(p.endsWith('/challenge'))return Response.json(createDeviceChallenge({vaultId,deviceId:JSON.parse(init.body).deviceId,crypto}));
  if(p.endsWith('/login'))return Response.json({token:'ef'.repeat(32),expiresAt:Date.now()+3600000});
  assert.equal(init.headers.Authorization,'Bearer '+'ef'.repeat(32));
  if(p.endsWith('/logout'))return Response.json({ok:true});
  if(p.endsWith('/updates')&&init.method==='POST'){
   const id=await envelopeId(init.body,crypto);let row=rows.find(x=>x.id===id);
   if(!row){row={id,seq:rows.length+1,envelope:Buffer.from(init.body).toString('base64')};rows.push(row);}
   return Response.json({id,seq:row.seq});
  }
  if(p.endsWith('/updates')){
   const after=Number(u.searchParams.get('after')),updates=rows.slice(after,after+20);
   return Response.json({updates,cursor:after+updates.length,more:after+updates.length<rows.length});
  }
  throw Error('Unexpected request');
 };
 const item={id:'a',text:'Fictitious task',done:false,nextStep:'',createdAt:'2026-01-01T00:00:00Z'};
 const make=async(items)=>{
  const indexedDB=new IDBFactory(),identity=await createDeviceIdentity(crypto);
  await createBrowserKeyStore(indexedDB,vaultId,identity.deviceId,'production').save({key:keyMaterial,fingerprint:'12'.repeat(8),confirmed:true});
  const options={indexedDB,identity,vaultId,baseUrl:'https://rumbo-private-sync.jose-arial.workers.dev',crypto,online:()=>online,fetcher};
  let raw=JSON.stringify({version:1,items,priorityIds:items.map(x=>x.id),sessions:[{id:'separate'}],timer:null,energy:'media',event:{title:'',at:''}});
  const storage={getItem:k=>k===key?raw:null},state=()=>JSON.parse(raw);
  const edit=fn=>{raw=JSON.stringify(fn(state()));};
  const assistant={getSnapshot:state,applySyncedTasks(expected,items,priorityIds,privateTaskSync){
   if(raw!==expected)return false;
   edit(s=>({...s,items,priorityIds,privateTaskSync}));return true;
  }};
  let session=await openProductionSession(options);
  const run=()=>syncTaskRecords({storage,assistant,session,deviceId:identity.deviceId,vaultId,crypto});
  const d={state,edit,run,tick:()=>session.tick(),read:()=>session.readWithQueued(),async reopen(){await session.close();session=await openProductionSession(options);},close:()=>session.close()};
  devices.set(identity.deviceId,d);return d;
 };
 const a=await make([item]),b=await make([]);
 try{
  assert.equal((await a.run()).queued,1);
  a.edit(s=>({...s,items:[{...item,nextStep:'offline edit'}]}));
  assert.equal((await a.run()).queued,1);
  const checkpoint=a.state().privateTaskSync;
  await a.reopen();
  assert.equal((await a.run()).queued,0);assert.deepEqual(a.state().privateTaskSync,checkpoint);
  assert.equal(calls,0);
  online=true;assert.equal((await a.tick()).state,'synced');assert.equal((await b.tick()).state,'synced');
  await b.run();assert.equal(b.state().items[0].nextStep,'offline edit');assert.equal(rows.length,2);
  b.edit(s=>({...s,items:s.items.map(t=>({...t,done:true})),priorityIds:[]}));
  assert.equal((await b.run()).queued,1);await b.tick();await a.tick();await a.run();
  assert.equal(a.state().items[0].done,true);assert.deepEqual(a.state().priorityIds,[]);
  b.edit(s=>({...s,items:[]}));assert.equal((await b.run()).queued,1);
  await b.tick();await a.tick();await a.run();assert.deepEqual(a.state().items,[]);
  assert.deepEqual(a.state().sessions,[{id:'separate'}]);assert.equal(rows.length,4);
  const newItem={...item,id:'b'};
  a.edit(s=>({...s,items:[newItem]}));await a.run();await a.tick();await b.tick();await b.run();
  online=false;
  a.edit(s=>({...s,items:[{...newItem,text:'left'}]}));await a.run();
  b.edit(s=>({...s,items:[{...newItem,text:'right'}]}));await b.run();
  online=true;await a.tick();await b.tick();await a.tick();
  assert.equal((await a.run()).reason,'conflict');assert.equal((await b.run()).reason,'conflict');
  assert.equal(a.state().items[0].text,'left');assert.equal(b.state().items[0].text,'right');
  assert.equal(rows.length,7);assert.ok(!JSON.stringify(rows).includes('Fictitious task'));
 }finally{await Promise.all([...devices.values()].map(d=>d.close()));}
});

test('queue write before a lost checkpoint is recovered without duplicating or resurrecting a task',async()=>{
 const t={id:'crash',text:'Fictitious',done:false,nextStep:'',createdAt:'2026-01-01T00:00:00Z'};
 const deviceId='a'.repeat(64),revisions=[];
 let raw=JSON.stringify({items:[t],priorityIds:[]}),accept=false;
 const storage={getItem:()=>raw},assistant={getSnapshot:()=>JSON.parse(raw),applySyncedTasks(expected,items,priorityIds,privateTaskSync){
  if(!accept||raw!==expected)return false;
  raw=JSON.stringify({items,priorityIds,privateTaskSync});return true;
 }};
 const session={readWithQueued:async()=>({revisions:[...revisions]}),queue:async r=>{revisions.push(r);}};
 const run=()=>syncTaskRecords({storage,assistant,session,deviceId,vaultId,crypto});
 assert.equal((await run()).reason,'local-change');assert.equal(revisions.length,1);
 accept=true;assert.equal((await run()).queued,0);assert.equal(revisions.length,1);
 // Simulate a different save before the checkpoint reached storage.
 raw=JSON.stringify({items:[],priorityIds:[]});
 assert.equal((await run()).reason,'conflict');assert.deepEqual(JSON.parse(raw).items,[]);
 assert.equal(revisions.length,1);
});

test('compatible edits reconcile automatically once with a valid checkpoint',async()=>{
 const deviceId='a'.repeat(64),other='b'.repeat(64),revisions=[];
 const task={id:'merge',text:'Fictitious',done:false,nextStep:'',createdAt:'2026-01-01T00:00:00Z'};
 let raw=JSON.stringify({items:[task],priorityIds:[]});
 const storage={getItem:()=>raw},assistant={getSnapshot:()=>JSON.parse(raw),applySyncedTasks(expected,items,priorityIds,privateTaskSync){
  if(expected!==raw)return false;
  assert.ok(privateTaskSync.heads.every(h=>/^task:[a-f0-9]{64}$/.test(h.revisionId)));
  raw=JSON.stringify({items,priorityIds,privateTaskSync});return true;
 }};
 const session={readWithQueued:async()=>({revisions:[...revisions]}),queue:async r=>{revisions.push(r);}};
 const run=()=>syncTaskRecords({storage,assistant,session,deviceId,vaultId,crypto});
 await run();const root=revisions[0];
 raw=JSON.stringify({...JSON.parse(raw),items:[{...task,text:'local'}]});await run();
 const {planTaskChanges}=await import('./production-task-reconcile.mjs');
 const remote=await planTaskChanges({before:[task],after:[{...task,nextStep:'remote'}],baseline:new Map([[root.recordId,root]]),deviceId:other,crypto});
 revisions.push(...remote);
 assert.equal((await run()).queued,1);
 assert.deepEqual(JSON.parse(raw).items,[{...task,text:'local',nextStep:'remote'}]);
 assert.equal(revisions.length,4);assert.equal((await run()).queued,0);assert.equal(revisions.length,4);
});
