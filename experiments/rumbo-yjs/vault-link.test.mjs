import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createVault,linkVault} from './vault-link.mjs';
import {sealRevision,openRevision} from './revision-envelope.mjs';
const secret='synthetic-recovery-secret-2026';
test('independent devices link to the same vault without transferring key',async()=>{
 const a=await createVault({secret,crypto});
 const b=await linkVault({manifest:JSON.parse(JSON.stringify(a.manifest)),expectedVaultId:a.manifest.vaultId,secret,crypto});
 const revision={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'synthetic only'},at:'2026-12-04T17:00:00Z'};
 const sealed=await sealRevision(revision,a.key,crypto);
 assert.equal((await openRevision(sealed.bytes,sealed.id,b,crypto)).revision.value.text,'synthetic only');
 assert.equal(b.extractable,false);
 assert.equal(JSON.stringify(a.manifest).includes(secret),false);
});
test('wrong secret and altered manifest rejected',async()=>{
 const {manifest}=await createVault({secret,crypto});
 const args={manifest,expectedVaultId:manifest.vaultId,secret,crypto};
 await assert.rejects(linkVault({...args,secret:secret+'x'}));
 const salt=(manifest.salt[0]==='0'?'1':'0')+manifest.salt.slice(1);
 await assert.rejects(linkVault({...args,manifest:{...manifest,salt}}));
 await assert.rejects(linkVault({...args,manifest:{...manifest,check:'00'.repeat(manifest.check.length/2)}}));
});
test('unexpected vault rejected even with correct recovery secret',async()=>{
 const a=await createVault({secret,crypto}),b=await createVault({secret,crypto});
 await assert.rejects(linkVault({manifest:b.manifest,expectedVaultId:a.manifest.vaultId,secret,crypto}),/Unexpected vault/);
});
