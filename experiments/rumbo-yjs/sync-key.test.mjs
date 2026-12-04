import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {deriveSyncKey,newVaultSalt} from './sync-key.mjs';
import {sealRevision,openRevision} from './revision-envelope.mjs';
const secret='synthetic-recovery-secret-2026',revision={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'synthetic only'},at:'2026-12-04T17:00:00Z'};
test('separately derived keys interoperate across simulated devices',async()=>{
 const salt=newVaultSalt(crypto);
 const a=await deriveSyncKey({secret,salt,crypto}),b=await deriveSyncKey({secret,salt:new Uint8Array(salt),crypto});
 assert.equal(a.extractable,false);assert.equal(b.algorithm.length,256);
 const sealed=await sealRevision(revision,a,crypto);
 assert.equal((await openRevision(sealed.bytes,sealed.id,b,crypto)).revision.value.text,'synthetic only');
});
test('different salts and secrets cannot decrypt existing revisions',async()=>{
 const salt=newVaultSalt(crypto),key=await deriveSyncKey({secret,salt,crypto});
 const sealed=await sealRevision(revision,key,crypto);
 for(const args of [{secret,salt:newVaultSalt(crypto)},{secret:secret+'x',salt}]){
  const wrong=await deriveSyncKey({...args,crypto});
  await assert.rejects(openRevision(sealed.bytes,sealed.id,wrong,crypto));
 }
});
test('rejects short secrets and invalid salts',async()=>{
 await assert.rejects(deriveSyncKey({secret:'short',salt:newVaultSalt(crypto),crypto}));
 await assert.rejects(deriveSyncKey({secret,salt:new Uint8Array(16),crypto}));
});
