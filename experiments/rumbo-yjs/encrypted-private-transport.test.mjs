import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openEncryptedRevisionStore} from './encrypted-revision-store.mjs';
import {createEncryptedPrivateTransport} from './encrypted-private-transport.mjs';
import {sealRevision,envelopeId} from './revision-envelope.mjs';
const name='rumbo-encrypted-revisions-v1-'+'ab'.repeat(16)+'-'+'cd'.repeat(32);
async function fixture(){
 const indexedDB=new IDBFactory(),key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const opts={indexedDB,key,name,crypto},store=await openEncryptedRevisionStore(opts);
 const revision=i=>({recordId:'task-'+i,revisionId:'rev-'+i,deviceId:'pc',parents:[],value:{text:'sample-'+i},at:'2026-12-04T17:00:00Z'});
 const a=await sealRevision(revision(1),key,crypto),b=await sealRevision(revision(2),key,crypto);
 const row=(e,seq)=>({seq,id:e.id,envelope:Buffer.from(e.bytes).toString('base64')});
 return {opts,store,a,b,row};
}
test('verified pages persist through reopening and resume from saved cursor',async()=>{
 const {opts,store,a,b,row}=await fixture(),seen=[];
 const client={append:async()=>{},pull:async cursor=>{seen.push(cursor);return cursor===0?{updates:[row(a,1)],cursor:1,more:true}:{updates:[row(b,2)],cursor:2,more:false};}};
 try{
  const t=createEncryptedPrivateTransport({client,store,key:opts.key,crypto});
  assert.deepEqual(await t.pull({maxPages:1}),{cursor:1,more:true,pages:1});
  store.close();const reopened=await openEncryptedRevisionStore(opts);
  try{const t2=createEncryptedPrivateTransport({client,store:reopened,key:opts.key,crypto});assert.equal((await t2.pull()).cursor,2);assert.equal((await reopened.read()).revisions.length,2);assert.deepEqual(seen,[0,1]);}finally{reopened.close();}
 }finally{store.close();}
});
test('tampered envelope aborts whole page without advancing cursor',async()=>{
 const {opts,store,a,b,row}=await fixture();
 const bad={...row(b,2),id:'0'.repeat(64)};
 const client={append:async()=>{},pull:async()=>({updates:[row(a,1),bad],cursor:2,more:false})};
 try{await assert.rejects(createEncryptedPrivateTransport({client,store,key:opts.key,crypto}).pull(),/digest mismatch/);assert.deepEqual(await store.read(),{cursor:0,revisions:[]});}finally{store.close();}
});
test('missing sequence cannot advance cursor',async()=>{
 const {opts,store,a,row}=await fixture();
 const client={append:async()=>{},pull:async()=>({updates:[row(a,2)],cursor:1,more:false})};
 try{await assert.rejects(createEncryptedPrivateTransport({client,store,key:opts.key,crypto}).pull(),/Invalid relay row/);assert.equal((await store.read()).cursor,0);}finally{store.close();}
});
test('send validates receipt and rejects invalid envelope before network call',async()=>{
 const {opts,store,a}=await fixture();let calls=0;
 const client={pull:async()=>{},append:async bytes=>{calls++;return {id:await envelopeId(bytes,crypto),seq:1};}};
 try{
  const t=createEncryptedPrivateTransport({client,store,key:opts.key,crypto});
  assert.deepEqual(await t.send(a),{id:a.id,seq:1});
  await assert.rejects(t.send({...a,id:'0'.repeat(64)}),/Invalid outgoing envelope/);assert.equal(calls,1);
  client.append=async()=>({id:a.id,seq:0});await assert.rejects(t.send(a),/Invalid acknowledgement/);
 }finally{store.close();}
});

test('production transport rejects laboratory ciphertext before sending or persisting',async()=>{
 const {opts,store,a,row}=await fixture();let calls=0;
 const client={append:async()=>{calls++;return {id:a.id,seq:1};},pull:async()=>({updates:[row(a,1)],cursor:1,more:false})};
 try{
  const t=createEncryptedPrivateTransport({client,store,key:opts.key,crypto,mode:'production'});
  await assert.rejects(t.send(a));assert.equal(calls,0);
  await assert.rejects(t.pull());assert.equal((await store.read()).cursor,0);
 }finally{store.close();}
});
