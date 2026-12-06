import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openOutbox,enqueue,pending,confirmed} from './revision-outbox.mjs';
import {openEncryptedRevisionStore} from './encrypted-revision-store.mjs';
import {createEncryptedPrivateTransport} from './encrypted-private-transport.mjs';
import {createPrivateCoordinator} from './private-coordinator.mjs';
import {sealRevision,envelopeId} from './revision-envelope.mjs';
async function fixture(){
 const indexedDB=new IDBFactory(),key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const opts={indexedDB,key,name:'rumbo-encrypted-revisions-v1-'+'ab'.repeat(16)+'-'+'cd'.repeat(32),crypto};
 const outbox=await openOutbox(indexedDB),store=await openEncryptedRevisionStore(opts);
 const envelope=await sealRevision({recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'sample'},at:'2026-12-04T17:00:00Z'},key,crypto);
 await enqueue(outbox,envelope,crypto);
 const rows=[];
 let sends=0,broken=false,hidden=false;
 const client={async append(bytes){sends++;const id=await envelopeId(bytes,crypto);let row=rows.find(r=>r.id===id);if(!row){row={id,seq:rows.length+1,envelope:Buffer.from(bytes).toString('base64')};rows.push(row);}return {id,seq:row.seq};},async pull(cursor){if(broken)throw Error('offline');const updates=hidden?[]:rows.slice(cursor);return {updates,cursor:cursor+updates.length,more:false};}};
 return {opts,outbox,store,client,envelope,rows,get sends(){return sends;},set broken(v){broken=v;},set hidden(v){hidden=v;}};
}
function coordinator(f,overrides={}){
 const store=overrides.store??f.store,outbox=overrides.outbox??f.outbox;
 const transport=createEncryptedPrivateTransport({client:f.client,store,key:f.opts.key,crypto});
 return createPrivateCoordinator({outbox,transport,store,online:()=>true,...overrides});
}
test('receipt survives failed pull and reopening until durable local receipt',async()=>{
 const f=await fixture();let now=0;
 try{
  f.broken=true;assert.equal((await coordinator(f,{clock:()=>now}).tick()).state,'retry');
  assert.equal((await pending(f.outbox)).length,0);assert.equal((await confirmed(f.outbox)).length,1);assert.equal((await f.store.read()).cursor,0);
  f.outbox.close();f.store.close();f.broken=false;now=1000;
  const outbox=await openOutbox(f.opts.indexedDB),store=await openEncryptedRevisionStore(f.opts);
  try{const result=await coordinator(f,{outbox,store,clock:()=>now}).tick();assert.equal(result.state,'synced');assert.equal((await confirmed(outbox)).length,0);assert.equal((await store.read()).revisions.length,1);assert.equal(f.sends,1);}finally{outbox.close();store.close();}
 }finally{f.outbox.close();f.store.close();}
});
test('unreceived acknowledgement remains pending until matching revision arrives',async()=>{
 const f=await fixture();try{f.hidden=true;const c=coordinator(f);assert.equal((await c.tick()).state,'pending');assert.equal((await confirmed(f.outbox)).length,1);f.hidden=false;assert.equal((await c.tick()).state,'synced');assert.equal((await confirmed(f.outbox)).length,0);}finally{f.outbox.close();f.store.close();}
});
test('offline and simultaneous ticks preserve queue and avoid duplicate send',async()=>{
 const f=await fixture();let online=false;try{const c=coordinator(f,{online:()=>online});assert.equal((await c.tick()).state,'offline');assert.equal((await pending(f.outbox)).length,1);online=true;const a=c.tick(),b=c.tick();assert.equal(a,b);assert.equal((await a).state,'synced');assert.equal(f.sends,1);c.stop();assert.equal((await c.tick()).state,'stopped');}finally{f.outbox.close();f.store.close();}
});
