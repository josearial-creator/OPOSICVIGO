import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createDeviceIdentity,createDeviceChallenge,signDeviceChallenge} from './device-identity.mjs';
import {createDurableRegistry} from './durable-device-registry.mjs';
// Transactional mock: serial execution, cloned values, rollback on failure.
function memoryStorage(){
 let data=new Map(),tail=Promise.resolve();
 return {async get(k){await tail;return structuredClone(data.get(k));},transaction(fn){
 const run=tail.then(async()=>{const draft=structuredClone(data);const result=await fn({get:async k=>structuredClone(draft.get(k)),put:async(k,v)=>{draft.set(k,structuredClone(v));}});data=draft;return result;});
 tail=run.catch(()=>{});return run;
 }};
}
const vaultId='ab'.repeat(16);
async function enroll(reg,id){
 const challenge=createDeviceChallenge({vaultId,deviceId:id.deviceId,crypto});
 await reg.enroll({challenge,publicJwk:id.publicJwk,signature:await signDeviceChallenge({identity:id,challenge,crypto})});
}
async function proof(reg,id){const challenge=await reg.issue(id.deviceId);return {challenge,signature:await signDeviceChallenge({identity:id,challenge,crypto})};}
test('registry recreation preserves enrollment, nonce consumption and revocation',async()=>{
 const storage=memoryStorage(),open=()=>createDurableRegistry({storage,vaultId,crypto});
 const a=await createDeviceIdentity(crypto),b=await createDeviceIdentity(crypto);
 await enroll(open(),a);await enroll(open(),b);
 const p=await proof(open(),a);
 const results=await Promise.allSettled([open().authenticate(p),open().authenticate(p)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 await assert.rejects(open().authenticate(p),/Invalid challenge/);
 const outstanding=await proof(open(),a);await open().revoke(a.deviceId);
 await assert.rejects(open().authenticate(outstanding),/not authorized/);
 await assert.rejects(open().issue(a.deviceId),/not authorized/);
 assert.equal((await open().authenticate(await proof(open(),b))).deviceId,b.deviceId);
 assert.equal((await open().list()).filter(d=>d.revoked).length,1);
});
test('expired challenges stay consumed across recreation',async()=>{
 const storage=memoryStorage();let now=0;
 const open=()=>createDurableRegistry({storage,vaultId,crypto,clock:()=>now,ttl:1000});
 const a=await createDeviceIdentity(crypto);await enroll(open(),a);
 const p=await proof(open(),a);now=1000;
 await assert.rejects(open().authenticate(p),/Expired challenge/);
 await assert.rejects(open().authenticate(p),/Invalid challenge/);
});
