import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createPrivateVault,unlockPrivateVault} from './private-vault.mjs';
import {createDeviceIdentity,createDeviceChallenge,signDeviceChallenge} from './device-identity.mjs';
import {createDurableRegistry} from './durable-device-registry.mjs';
import {createSessionService} from './session-service.mjs';
import {sealRevision,openRevision} from './revision-envelope.mjs';
import {resolveRecord} from './conflict-resolution.mjs';
import {inspectRevisions} from './record-revisions.mjs';
// Reference integration test only. In-memory transactions are not a Cloudflare deployment.
function storage(){
 let data=new Map(),tail=Promise.resolve();
 return {async get(k){await tail;return structuredClone(data.get(k));},transaction(fn){
 const run=tail.then(async()=>{const draft=structuredClone(data);const result=await fn({get:async k=>structuredClone(draft.get(k)),put:async(k,v)=>draft.set(k,structuredClone(v))});data=draft;return result;});
 tail=run.catch(()=>{});return run;
 }};
}
test('private vault, two authorized devices, encrypted conflict resolution and revocation',async()=>{
 const vault=await createPrivateVault({crypto}),vaultId=vault.manifest.vaultId;
 const mobileKey=await unlockPrivateVault({manifest:vault.manifest,expectedVaultId:vaultId,recoveryCode:vault.recoveryCode,crypto});
 const db=storage(),registry=createDurableRegistry({storage:db,vaultId,crypto});
 const sessions=()=>createSessionService({storage:db,vaultId,crypto});
 const pc=await createDeviceIdentity(crypto),mobile=await createDeviceIdentity(crypto);
 async function login(identity){
  const c=createDeviceChallenge({vaultId,deviceId:identity.deviceId,crypto});
  await registry.enroll({challenge:c,publicJwk:identity.publicJwk,signature:await signDeviceChallenge({identity,challenge:c,crypto})});
  const challenge=await registry.issue(identity.deviceId);
  return sessions().login({challenge,signature:await signDeviceChallenge({identity,challenge,crypto})});
 }
 const p=await login(pc),m=await login(mobile);
 const a={recordId:'synthetic-task',revisionId:'a',deviceId:pc.deviceId,parents:[],value:{text:'initial',done:false},at:'2026-12-05T12:00:00Z'};
 const b={...a,revisionId:'b',parents:['a'],value:{text:'changed',done:false}};
 const c={...a,revisionId:'c',deviceId:mobile.deviceId,parents:['a'],value:{text:'initial',done:true}};
 const wire=[];
 // Simulate authenticated upload. This is not a request-atomic relay implementation.
 async function upload(session,revision,key){
  const auth=await sessions().authorize(session.token);
  assert.equal(auth.deviceId,revision.deviceId);
  wire.push(await sealRevision(revision,key,crypto));
 }
 async function download(session,key){
  await sessions().authorize(session.token);
  return Promise.all(wire.map(async x=>(await openRevision(x.bytes,x.id,key,crypto)).revision));
 }
 await upload(p,a,vault.key);await upload(p,b,vault.key);await upload(m,c,mobileKey);
 const revisions=await download(p,vault.key);
 assert.equal(inspectRevisions(a.recordId,revisions).state,'conflict');
 const d=resolveRecord({recordId:a.recordId,revisions,expectedHeads:['b','c'],revisionId:'d',deviceId:pc.deviceId,at:a.at});
 await upload(p,d,vault.key);
 const result=await download(m,mobileKey);
 assert.equal(result.length,4);assert.deepEqual(inspectRevisions(a.recordId,result).heads[0].value,{text:'changed',done:true});
 await registry.revoke(mobile.deviceId);
 await assert.rejects(download(m,mobileKey),/not authorized/);
 await assert.rejects(upload(m,c,mobileKey),/not authorized/);
 assert.equal((await download(p,vault.key)).length,4);
 // Revocation cannot erase previously downloaded ciphertext or a known key.
 assert.equal((await openRevision(wire[0].bytes,wire[0].id,mobileKey,crypto)).revision.recordId,a.recordId);
});
