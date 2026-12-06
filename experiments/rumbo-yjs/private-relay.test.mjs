import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createPrivateRelay} from './private-relay.mjs';
import {createDurableRegistry} from './durable-device-registry.mjs';
import {createSessionService} from './session-service.mjs';
import {createDeviceIdentity,createDeviceChallenge,signDeviceChallenge} from './device-identity.mjs';
function storage(){
 let data=new Map(),tail=Promise.resolve();
 return {async get(k){await tail;return structuredClone(data.get(k));},transaction(fn){
 const run=tail.then(async()=>{const draft=structuredClone(data);const result=await fn({get:async k=>structuredClone(draft.get(k)),put:async(k,v)=>draft.set(k,structuredClone(v))});data=draft;return result;});
 tail=run.catch(()=>{});return run;
 }};
}
test('transactional relay authorizes every operation, isolates vaults and deduplicates',async()=>{
 const db=storage(),vaultId='ab'.repeat(16);let now=0;
 const opts={storage:db,vaultId,crypto,clock:()=>now};
 const reg=createDurableRegistry(opts),sessions=createSessionService({...opts,ttl:1000}),relay=createPrivateRelay(opts);
 async function login(){
  const identity=await createDeviceIdentity(crypto);
  const c=createDeviceChallenge({vaultId,deviceId:identity.deviceId,crypto});
  await reg.enroll({challenge:c,publicJwk:identity.publicJwk,signature:await signDeviceChallenge({identity,challenge:c,crypto})});
  const challenge=await reg.issue(identity.deviceId);
  const s=await sessions.login({challenge,signature:await signDeviceChallenge({identity,challenge,crypto})});
  return {...s,identity};
 }
 const a=await login(),b=await login(),bytes=crypto.getRandomValues(new Uint8Array(32));
 await assert.rejects(relay.append('00'.repeat(32),bytes),/Unauthorized/);
 const first=await relay.append(a.token,bytes);
 assert.deepEqual(await relay.append(a.token,bytes),first);
 const page=await relay.pull(b.token);
 assert.equal(page.cursor,1);assert.deepEqual(page.updates[0].bytes,bytes);
 await assert.rejects(createPrivateRelay({...opts,vaultId:'cd'.repeat(16)}).pull(a.token),/Unauthorized/);
 await reg.revoke(b.identity.deviceId);
 await assert.rejects(relay.pull(b.token),/Unauthorized/);
 await assert.rejects(relay.append(b.token,bytes),/Unauthorized/);
 assert.equal((await relay.pull(a.token)).cursor,1);
 now=1000;await assert.rejects(relay.pull(a.token),/Unauthorized/);
});

async function capacityFixture(limits){
 const db=storage(),vaultId='ab'.repeat(16),clock=()=>0;
 const opts={storage:db,vaultId,crypto,clock};
 const reg=createDurableRegistry(opts),sessions=createSessionService({...opts,ttl:1000});
 const identity=await createDeviceIdentity(crypto);
 const c=createDeviceChallenge({vaultId,deviceId:identity.deviceId,crypto});
 await reg.enroll({challenge:c,publicJwk:identity.publicJwk,signature:await signDeviceChallenge({identity,challenge:c,crypto})});
 const challenge=await reg.issue(identity.deviceId);
 const {token}=await sessions.login({challenge,signature:await signDeviceChallenge({identity,challenge,crypto})});
 return {relay:createPrivateRelay({...opts,limits}),token};
}
test('configured row capacity rejects new writes but accepts retries',async()=>{
 const {relay,token}=await capacityFixture({maxRows:2,maxBytes:65536});
 const a=new Uint8Array(32).fill(1),b=new Uint8Array(32).fill(2),c=new Uint8Array(32).fill(3);
 const first=await relay.append(token,a);await relay.append(token,b);
 await assert.rejects(relay.append(token,c),/quota reached/);
 assert.deepEqual(await relay.append(token,a),first);
 assert.equal((await relay.pull(token)).cursor,2);
});
test('byte capacity rejects overflow without losing existing ciphertext',async()=>{
 const {relay,token}=await capacityFixture({maxRows:100,maxBytes:65536});
 const a=new Uint8Array(65536).fill(1);
 await relay.append(token,a);
 await assert.rejects(relay.append(token,new Uint8Array(32)),/quota reached/);
 const page=await relay.pull(token);
 assert.equal(page.cursor,1);assert.deepEqual(page.updates[0].bytes,a);
});
test('invalid capacity is rejected before use',()=>{
 const opts={storage:storage(),vaultId:'ab'.repeat(16),crypto};
 for(const limits of [{maxRows:0,maxBytes:65536},{maxRows:100001,maxBytes:65536},{maxRows:1,maxBytes:65535},{maxRows:1,maxBytes:256*1024*1024+1},{maxRows:1.5,maxBytes:65536}]){
  assert.throws(()=>createPrivateRelay({...opts,limits}),/Invalid relay capacity/);
 }
});
test('configured capacity accepts data above the former row limit',async()=>{
 const {relay,token}=await capacityFixture({maxRows:1001,maxBytes:65536});
 for(let i=0;i<1001;i++){const bytes=new Uint8Array(32);new DataView(bytes.buffer).setUint32(0,i);await relay.append(token,bytes);}
 const page=await relay.pull(token,1000);assert.equal(page.cursor,1001);assert.equal(page.more,false);
});
