import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createDeviceIdentity,createDeviceChallenge,signDeviceChallenge} from './device-identity.mjs';
import {createDurableRegistry} from './durable-device-registry.mjs';
import {createSessionService} from './session-service.mjs';
function memoryStorage(){
 let data=new Map(),tail=Promise.resolve();
 return {async get(k){await tail;return structuredClone(data.get(k));},transaction(fn){
 const run=tail.then(async()=>{const draft=structuredClone(data);const result=await fn({get:async k=>structuredClone(draft.get(k)),put:async(k,v)=>{draft.set(k,structuredClone(v));}});data=draft;return result;});
 tail=run.catch(()=>{});return run;
 }};
}
const vaultId='ab'.repeat(16);
async function setup(){
 let now=0;const storage=memoryStorage(),clock=()=>now;
 const reg=createDurableRegistry({storage,vaultId,crypto,clock});
 const open=()=>createSessionService({storage,vaultId,crypto,clock,ttl:1000});
 const id=await createDeviceIdentity(crypto);
 const c=createDeviceChallenge({vaultId,deviceId:id.deviceId,crypto});
 await reg.enroll({challenge:c,publicJwk:id.publicJwk,signature:await signDeviceChallenge({identity:id,challenge:c,crypto})});
 async function login(){const challenge=await reg.issue(id.deviceId);return open().login({challenge,signature:await signDeviceChallenge({identity:id,challenge,crypto})});}
 return {storage,reg,open,id,login,advance:n=>{now+=n;}};
}
test('session survives service recreation; only hash stored; renewal invalidates old token',async()=>{
 const s=await setup(),a=await s.login();
 assert.equal((await s.open().authorize(a.token)).deviceId,s.id.deviceId);
 const rows=await s.storage.get('experimental-sessions:'+vaultId);
 assert.equal(JSON.stringify(rows).includes(a.token),false);
 const results=await Promise.allSettled([s.open().renew(a.token),s.open().renew(a.token)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const b=results.find(r=>r.status==='fulfilled').value;
 await assert.rejects(s.open().authorize(a.token),/Invalid session/);
 assert.equal((await s.open().authorize(b.token)).deviceId,s.id.deviceId);
 await s.open().logout(b.token);await assert.rejects(s.open().authorize(b.token));
});
test('expiry and device revocation prevent authorization and renewal',async()=>{
 const s=await setup(),a=await s.login();s.advance(1000);
 await assert.rejects(s.open().authorize(a.token));await assert.rejects(s.open().renew(a.token));
 const b=await s.login();await s.reg.revoke(s.id.deviceId);
 await assert.rejects(s.open().authorize(b.token),/not authorized/);
 await assert.rejects(s.open().renew(b.token),/not authorized/);
});
test('new login replaces the previous session for the same device',async()=>{
 const s=await setup(),a=await s.login(),b=await s.login();
 await assert.rejects(s.open().authorize(a.token));assert.equal((await s.open().authorize(b.token)).deviceId,s.id.deviceId);
});
