import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {sealRevision,openRevision,envelopeId} from './revision-envelope.mjs';
import {createRevision} from './record-revisions.mjs';
const key=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const revision={recordId:'task-1',revisionId:'r1',deviceId:'pc',parents:[],value:{text:'synthetic only'},at:'2026-12-04T17:00:00Z'};
test('authenticated encryption roundtrip and distinct IVs',async()=>{
 const k=await key(),a=await sealRevision(revision,k,crypto),b=await sealRevision(revision,k,crypto);
 assert.notEqual(a.id,b.id);assert.notDeepEqual(a.bytes.slice(0,12),b.bytes.slice(0,12));
 assert.deepEqual(await openRevision(a.bytes,a.id,k,crypto),{envelopeId:a.id,revision:createRevision(revision)});
});
test('tampering fails digest and authentication even with recomputed digest',async()=>{
 const k=await key(),a=await sealRevision(revision,k,crypto);
 a.bytes[15]^=1;
 await assert.rejects(openRevision(a.bytes,a.id,k,crypto),/digest mismatch/);
 await assert.rejects(openRevision(a.bytes,await envelopeId(a.bytes,crypto),k,crypto));
});
test('wrong key rejected',async()=>{
 const a=await sealRevision(revision,await key(),crypto);
 await assert.rejects(openRevision(a.bytes,a.id,await key(),crypto));
});
test('explicit deletion survives encrypted roundtrip',async()=>{
 const k=await key(),r={...revision,deleted:true,value:undefined};
 const a=await sealRevision(r,k,crypto);
 assert.equal((await openRevision(a.bytes,a.id,k,crypto)).revision.deleted,true);
});
test('rejects extractable keys and oversized payloads',async()=>{
 const k=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);
 await assert.rejects(sealRevision(revision,k,crypto),/nonextractable/);
 await assert.rejects(sealRevision({...revision,value:{text:'x'.repeat(262144)}},await key(),crypto),/limit/);
});

test('production and laboratory envelopes are cryptographically separated',async()=>{
 const k=await key(),a=await sealRevision(revision,k,crypto,'production'),b=await sealRevision(revision,k,crypto);
 assert.deepEqual((await openRevision(a.bytes,a.id,k,crypto,'production')).revision,createRevision(revision));
 await assert.rejects(openRevision(a.bytes,a.id,k,crypto));
 await assert.rejects(openRevision(b.bytes,b.id,k,crypto,'production'));
 await assert.rejects(sealRevision(revision,k,crypto,'invalid'),/Invalid envelope mode/);
});
