import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {generateRecoveryCode,createPrivateVault,unlockPrivateVault} from './private-vault.mjs';
test('random recovery codes have 256-bit payload and independent generation',()=>{
 const a=generateRecoveryCode(crypto),b=generateRecoveryCode(crypto);
 assert.match(a,/^R1-[0-9a-f]{64}$/);assert.notEqual(a,b);
});
test('private vault unlocks on another device without storing secret in manifest',async()=>{
 const a=await createPrivateVault({crypto});
 const key=await unlockPrivateVault({manifest:JSON.parse(JSON.stringify(a.manifest)),expectedVaultId:a.manifest.vaultId,recoveryCode:a.recoveryCode,crypto});
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const plain=new TextEncoder().encode('synthetic');
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},a.key,plain);
 assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,cipher)),plain);
 assert.equal(key.extractable,false);assert.equal(JSON.stringify(a.manifest).includes(a.recoveryCode),false);
});
test('rejects malformed, incorrect and cross-vault credentials',async()=>{
 const a=await createPrivateVault({crypto}),b=await createPrivateVault({crypto});
 const args={manifest:a.manifest,expectedVaultId:a.manifest.vaultId,recoveryCode:a.recoveryCode,crypto};
 await assert.rejects(unlockPrivateVault({...args,recoveryCode:'public-password'}),/Invalid recovery code/);
 await assert.rejects(unlockPrivateVault({...args,recoveryCode:b.recoveryCode}));
 await assert.rejects(unlockPrivateVault({...args,manifest:b.manifest}),/Unexpected vault/);
});
