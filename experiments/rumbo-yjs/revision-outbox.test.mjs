import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {sealRevision} from './revision-envelope.mjs';
import {openOutbox,enqueue,pending,flushOutbox,confirmed,retireConfirmed} from './revision-outbox.mjs';
const key=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const revision={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'synthetic only'},at:'2026-12-04T17:00:00Z'};
test('ciphertext survives reopening and duplicate enqueue',async()=>{
 const factory=new IDBFactory(),k=await key(),e=await sealRevision(revision,k,crypto);
 let db=await openOutbox(factory);await enqueue(db,e,crypto);await enqueue(db,e,crypto);db.close();
 db=await openOutbox(factory);const rows=await pending(db);
 assert.equal(rows.length,1);assert.deepEqual(rows[0],e);db.close();
});
test('failed send retains bytes; valid retry removes only acknowledged entry',async()=>{
 const db=await openOutbox(new IDBFactory()),e=await sealRevision(revision,await key(),crypto);
 await enqueue(db,e,crypto);
 await assert.rejects(flushOutbox(db,{send:async()=>{throw Error('offline');}}),/offline/);
 assert.deepEqual((await pending(db))[0],e);
 const result=await flushOutbox(db,{send:async x=>{assert.deepEqual(x,e);return {id:x.id,seq:1};}});
 assert.deepEqual(result,{sent:1,remaining:0});db.close();
});
test('invalid acknowledgement or altered ciphertext cannot delete queued update',async()=>{
 const db=await openOutbox(new IDBFactory()),e=await sealRevision(revision,await key(),crypto);
 await enqueue(db,e,crypto);
 await assert.rejects(flushOutbox(db,{send:async()=>({id:'wrong',seq:1})}),/acknowledgement/);
 const bytes=e.bytes.slice();bytes[15]^=1;
 await assert.rejects(enqueue(db,{id:e.id,bytes},crypto),/Invalid outgoing/);
 assert.equal((await pending(db)).length,1);db.close();
});
test('flush limit leaves unprocessed entries pending',async()=>{
 const db=await openOutbox(new IDBFactory()),k=await key();
 await enqueue(db,await sealRevision(revision,k,crypto),crypto);
 await enqueue(db,await sealRevision({...revision,revisionId:'b'},k,crypto),crypto);
 assert.deepEqual(await flushOutbox(db,{send:async e=>({id:e.id,seq:1})},{limit:1}),{sent:1,remaining:1});db.close();
});
test('production database names rejected',async()=>{
 await assert.rejects(openOutbox(new IDBFactory(),'rumbo-production'),/isolated/);
});

test('confirmed ciphertext survives closing before receipt; only durable receipt permits retirement',async()=>{
 const factory=new IDBFactory(),e=await sealRevision(revision,await key(),crypto);
 let db=await openOutbox(factory);await enqueue(db,e,crypto);
 await flushOutbox(db,{send:async x=>({id:x.id,seq:7})},{retainConfirmed:true});
 assert.equal((await pending(db)).length,0);db.close();
 db=await openOutbox(factory);assert.deepEqual(await confirmed(db),[{...e,seq:7}]);
 await retireConfirmed(db,[e.id]);assert.equal((await confirmed(db)).length,0);db.close();
});
test('existing version one queue survives schema upgrade',async()=>{
 const factory=new IDBFactory(),e=await sealRevision(revision,await key(),crypto);
 await new Promise((resolve,reject)=>{const r=factory.open('rumbo-outbox-synthetic-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('pending',{keyPath:'id'});r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('pending','readwrite');tx.objectStore('pending').add(e);tx.oncomplete=()=>{db.close();resolve();};};});
 const db=await openOutbox(factory);assert.deepEqual(await pending(db),[e]);assert.deepEqual(await confirmed(db),[]);db.close();
});
