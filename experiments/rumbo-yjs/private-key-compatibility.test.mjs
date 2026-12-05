import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {generateRecoveryCode,transferKey,keyFingerprint,makeTestRecord,inspectTestPage} from './private-transfer.mjs';
test('matching fingerprints and explicit incompatible records do not block later synthetic records',async()=>{
 const vaultId='ab'.repeat(16),a=generateRecoveryCode(crypto),b=generateRecoveryCode(crypto);
 assert.equal(await keyFingerprint(a,vaultId,crypto),await keyFingerprint(a,vaultId,crypto));
 assert.notEqual(await keyFingerprint(a,vaultId,crypto),await keyFingerprint(b,vaultId,crypto));
 const key=await transferKey(a,vaultId,crypto),other=await transferKey(b,vaultId,crypto);
 const rows=await Promise.all([makeTestRecord({key:other,deviceId:'old',crypto}),makeTestRecord({key,deviceId:'new',crypto})]);
 const page={updates:rows.map((r,i)=>({seq:i+1,id:r.id,envelope:Buffer.from(r.bytes).toString('base64')})),cursor:2,more:false};
 const result=await inspectTestPage({page,after:0,key,crypto});
 assert.deepEqual(result.incompatible,[1]);assert.equal(result.records[0].seq,2);
 await assert.rejects(inspectTestPage({page:{...page,updates:[{...page.updates[0],id:'0'.repeat(64)},page.updates[1]]},after:0,key,crypto}),/Envelope digest mismatch/);
});
