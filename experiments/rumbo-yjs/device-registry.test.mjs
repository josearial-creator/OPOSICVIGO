import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createDeviceIdentity,createDeviceChallenge,signDeviceChallenge} from './device-identity.mjs';
import {createDeviceRegistry} from './device-registry.mjs';
const vaultId='ab'.repeat(16);
async function enroll(reg,id){
 const challenge=createDeviceChallenge({vaultId,deviceId:id.deviceId,crypto});
 const signature=await signDeviceChallenge({identity:id,challenge,crypto});
 await reg.enroll({challenge,signature,publicJwk:id.publicJwk});
}
async function proof(reg,id){
 const challenge=reg.issue(id.deviceId);
 return {challenge,signature:await signDeviceChallenge({identity:id,challenge,crypto})};
}
test('authorized devices authenticate once; concurrent replay fails',async()=>{
 const reg=createDeviceRegistry({vaultId,crypto}),id=await createDeviceIdentity(crypto);
 assert.throws(()=>reg.issue(id.deviceId),/not authorized/);
 await enroll(reg,id);
 const p=await proof(reg,id);
 const results=await Promise.allSettled([reg.authenticate(p),reg.authenticate(p)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 await assert.rejects(reg.authenticate(p),/Invalid challenge/);
});
test('expiration and revocation block access without removing other devices',async()=>{
 let now=0;
 const reg=createDeviceRegistry({vaultId,crypto,clock:()=>now,ttl:1000});
 const a=await createDeviceIdentity(crypto),b=await createDeviceIdentity(crypto);
 await enroll(reg,a);await enroll(reg,b);
 const expired=await proof(reg,a);now=1000;
 await assert.rejects(reg.authenticate(expired),/Expired challenge/);
 const p=await proof(reg,a);reg.revoke(a.deviceId);
 await assert.rejects(reg.authenticate(p),/not authorized/);
 assert.throws(()=>reg.issue(a.deviceId),/not authorized/);
 await assert.rejects(enroll(reg,a),/Enrollment unavailable/);
 assert.equal((await reg.authenticate(await proof(reg,b))).deviceId,b.deviceId);
 assert.equal(reg.list().filter(d=>d.revoked).length,1);
});
test('invalid signature and replacement challenge do not authorize device',async()=>{
 const reg=createDeviceRegistry({vaultId,crypto}),id=await createDeviceIdentity(crypto);
 await enroll(reg,id);const old=await proof(reg,id),p=await proof(reg,id);
 await assert.rejects(reg.authenticate(old),/Invalid challenge/);
 await assert.rejects(reg.authenticate({...p,signature:new Uint8Array(64)}),/Invalid device proof/);
 await assert.rejects(reg.authenticate(p),/Invalid challenge/);
});
