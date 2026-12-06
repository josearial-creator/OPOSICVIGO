import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createPrivateHttp} from './private-http.mjs';
import {createDeviceIdentity,createDeviceChallenge,signDeviceChallenge} from './device-identity.mjs';
function storage(){let data=new Map(),tail=Promise.resolve();return {async get(k){await tail;return structuredClone(data.get(k));},transaction(fn){const run=tail.then(async()=>{const draft=structuredClone(data);const result=await fn({get:async k=>structuredClone(draft.get(k)),put:async(k,v)=>draft.set(k,structuredClone(v))});data=draft;return result;});tail=run.catch(()=>{});return run;}};}
const vaultId='ab'.repeat(16),adminSecret='synthetic-admin-only-not-for-production',hex=b=>Buffer.from(b).toString('hex');
const req=(path,method='GET',token='',data)=>new Request('https://private.example.invalid'+path,{method,headers:{Authorization:'Bearer '+token,...(data===undefined?{}:{'Content-Type':data instanceof Uint8Array?'application/octet-stream':'application/json'})},body:data===undefined?undefined:data instanceof Uint8Array?data:JSON.stringify(data)});
test('disabled by default and admin credential separate from session',async()=>{
 const opts={storage:storage(),vaultId,adminSecret,crypto};
 assert.equal((await createPrivateHttp(opts)(req('/private/admin/devices','GET',adminSecret))).status,503);
 const handle=createPrivateHttp({...opts,enabled:true});
 assert.equal((await handle(req('/private/admin/devices'))).status,401);
 assert.equal((await handle(req('/private/updates','GET',adminSecret))).status,401);
 assert.equal((await handle(req('/updates','GET',adminSecret))).status,404);
});
test('HTTP enrollment, login, ciphertext transfer, renewal and revocation',async()=>{
 const handle=createPrivateHttp({storage:storage(),vaultId,adminSecret,crypto,enabled:true});
 const identity=await createDeviceIdentity(crypto);
 const arbitrary=createDeviceChallenge({vaultId,deviceId:identity.deviceId,crypto});
 const arbitraryProof={challenge:arbitrary,publicJwk:identity.publicJwk,signature:hex(await signDeviceChallenge({identity,challenge:arbitrary,crypto}))};
 assert.equal((await handle(req('/private/admin/enroll','POST',adminSecret,arbitraryProof))).status,401);
 assert.equal((await handle(req('/private/admin/enrollment-challenge','POST','wrong',{deviceId:identity.deviceId}))).status,401);
 const issued=await handle(req('/private/admin/enrollment-challenge','POST',adminSecret,{deviceId:identity.deviceId}));assert.equal(issued.status,200);
 const c=await issued.json();
 const p={challenge:c,publicJwk:identity.publicJwk,signature:hex(await signDeviceChallenge({identity,challenge:c,crypto}))};
 assert.equal((await handle(req('/private/admin/enroll','POST','wrong',p))).status,401);
 assert.equal((await handle(req('/private/admin/enroll','POST',adminSecret,p))).status,201);
 assert.equal((await handle(req('/private/admin/enroll','POST',adminSecret,p))).status,401);
 const challenge=await (await handle(req('/private/challenge','POST','',{deviceId:identity.deviceId}))).json();
 const proof={challenge,signature:hex(await signDeviceChallenge({identity,challenge,crypto}))};
 const login=await handle(req('/private/login','POST','',proof));assert.equal(login.status,200);
 const {token}=await login.json();
 assert.equal((await handle(req('/private/login','POST','',proof))).status,401);
 assert.equal((await handle(req('/private/admin/devices','GET',token))).status,401);
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 const sent=await handle(req('/private/updates','POST',token,bytes));assert.equal(sent.status,200);
 const page=await (await handle(req('/private/updates','GET',token))).json();
 assert.equal(page.cursor,1);assert.deepEqual(Buffer.from(page.updates[0].envelope,'base64'),Buffer.from(bytes));
 const renewed=await (await handle(req('/private/renew','POST',token))).json();
 assert.equal((await handle(req('/private/updates','GET',token))).status,401);
 assert.equal((await handle(req('/private/updates','GET',renewed.token))).status,200);
 assert.equal((await handle(req('/private/admin/revoke','POST',adminSecret,{deviceId:identity.deviceId}))).status,200);
 assert.equal((await handle(req('/private/updates','GET',renewed.token))).status,401);
 assert.equal((await handle(req('/private/updates','POST',renewed.token,bytes))).status,401);
});

test('server enrollment challenge expires and cannot be reused',async()=>{
 let now=0;
 const handle=createPrivateHttp({storage:storage(),vaultId,adminSecret,crypto,enabled:true,clock:()=>now});
 const identity=await createDeviceIdentity(crypto);
 const c=await (await handle(req('/private/admin/enrollment-challenge','POST',adminSecret,{deviceId:identity.deviceId}))).json();
 const p={challenge:c,publicJwk:identity.publicJwk,signature:hex(await signDeviceChallenge({identity,challenge:c,crypto}))};
 now=60000;
 assert.equal((await handle(req('/private/admin/enroll','POST',adminSecret,p))).status,401);
 assert.equal((await handle(req('/private/admin/enroll','POST',adminSecret,p))).status,401);
 const c2=await (await handle(req('/private/admin/enrollment-challenge','POST',adminSecret,{deviceId:identity.deviceId}))).json();
 const p2={...p,challenge:c2,signature:hex(await signDeviceChallenge({identity,challenge:c2,crypto}))};
 const results=await Promise.all([handle(req('/private/admin/enroll','POST',adminSecret,p2)),handle(req('/private/admin/enroll','POST',adminSecret,p2))]);
 assert.deepEqual(results.map(x=>x.status).sort(),[201,401]);
});

test('HTTP capacity forwards quota, preserves existing data and permits retry',async()=>{
 const handle=createPrivateHttp({storage:storage(),vaultId,adminSecret,crypto,enabled:true,limits:{maxRows:1,maxBytes:65536}});
 const identity=await createDeviceIdentity(crypto);
 const c=await (await handle(req('/private/admin/enrollment-challenge','POST',adminSecret,{deviceId:identity.deviceId}))).json();
 const proof={challenge:c,publicJwk:identity.publicJwk,signature:hex(await signDeviceChallenge({identity,challenge:c,crypto}))};
 assert.equal((await handle(req('/private/admin/enroll','POST',adminSecret,proof))).status,201);
 const challenge=await (await handle(req('/private/challenge','POST','',{deviceId:identity.deviceId}))).json();
 const login=await handle(req('/private/login','POST','',{challenge,signature:hex(await signDeviceChallenge({identity,challenge,crypto}))}));
 assert.equal(login.status,200);
 const {token}=await login.json(),a=new Uint8Array(32).fill(1),b=new Uint8Array(32).fill(2);
 const first=await handle(req('/private/updates','POST',token,a));assert.equal(first.status,200);
 const receipt=await first.json();
 assert.equal((await handle(req('/private/updates','POST',token,b))).status,507);
 const retry=await handle(req('/private/updates','POST',token,a));assert.equal(retry.status,200);assert.deepEqual(await retry.json(),receipt);
 const page=await (await handle(req('/private/updates','GET',token))).json();
 assert.equal(page.cursor,1);assert.deepEqual(Buffer.from(page.updates[0].envelope,'base64'),Buffer.from(a));
});
