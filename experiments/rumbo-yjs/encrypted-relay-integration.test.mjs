import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {initialize,handle,authorized} from './relay-core.mjs';
import {createTransport} from './revision-transport.mjs';
import {createVault,linkVault} from './vault-link.mjs';
import {openEncryptedStore,readEncryptedStore,readCiphertext} from './encrypted-store.mjs';
import {openOutbox,enqueue} from './revision-outbox.mjs';
import {sealRevision} from './revision-envelope.mjs';
import {createCoordinator} from './sync-coordinator.mjs';
test('two isolated clients exchange encrypted revisions through actual relay handler and SQLite',async()=>{
 const sqlDb=new DatabaseSync(':memory:');
 const sql={exec(q,...params){const stmt=sqlDb.prepare(q);if(/^SELECT/i.test(q)){const rows=stmt.all(...params);return {toArray:()=>rows,one:()=>rows[0]};}stmt.run(...params);return {};}};
 initialize(sql);
 const token='synthetic-relay-token-'.repeat(2);
 const fetcher=async(url,init)=>{const req=new Request(url,init);return await authorized(req,token)?handle(req,sql):new Response(null,{status:401});};
 const secret='synthetic-recovery-secret-2026';
 const {manifest,key}=await createVault({secret,crypto});
 const mobileKey=await linkVault({manifest,expectedVaultId:manifest.vaultId,secret,crypto});
 async function client(key){
  const factory=new IDBFactory(),db=await openEncryptedStore(factory),outbox=await openOutbox(factory);
  const transport=createTransport({baseUrl:'https://synthetic.example',token,fetcher,crypto,encrypted:true});
  const coordinator=createCoordinator({db,outbox,transport,key,online:()=>true});
  return {db,outbox,coordinator,key};
 }
 const pc=await client(key),mobile=await client(mobileKey);
 const original={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'initial'},at:'2026-12-04T17:00:00Z'};
 await enqueue(pc.outbox,await sealRevision(original,key,crypto),crypto);
 assert.equal((await pc.coordinator.tick()).state,'synced');
 assert.equal((await mobile.coordinator.tick()).state,'synced');
 await enqueue(pc.outbox,await sealRevision({...original,revisionId:'b',parents:['a'],value:{text:'pc'}},key,crypto),crypto);
 await enqueue(mobile.outbox,await sealRevision({...original,revisionId:'c',parents:['a'],deviceId:'mobile',value:{text:'mobile'}},mobileKey,crypto),crypto);
 assert.equal((await pc.coordinator.tick()).state,'synced');
 assert.equal((await mobile.coordinator.tick()).state,'synced');
 await pc.coordinator.tick();
 const a=await readEncryptedStore(pc.db,key,crypto),b=await readEncryptedStore(mobile.db,mobileKey,crypto);
 assert.equal(a.revisions.length,3);assert.deepEqual(a,b);
 assert.deepEqual(Object.keys(await readCiphertext(pc.db)).sort(),['cipher','iv','version']);
 assert.equal(sqlDb.prepare('SELECT COUNT(*) AS n FROM updates').get().n,3);
 for(const x of [pc,mobile]){x.db.close();x.outbox.close();}
 sqlDb.close();
});
