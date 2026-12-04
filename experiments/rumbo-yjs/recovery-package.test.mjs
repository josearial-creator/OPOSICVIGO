import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRecoveryPackage,verifyRecoveryPackage} from './recovery-package.mjs';
import {newKeyMetadata} from './keys.mjs';
test('portable encrypted recovery restores exact bytes and rejects incorrect passphrases',async()=>{
 const passphrase='synthetic local recovery password';
 const records=[['rumbo-evolucion-v1','{"real":[{"text":"Anotación ficticia"}]}'],['rumbo-asistente-v1','invalid JSON but must be preserved']];
 const bundle=await makeRecoveryPackage({metadata:newKeyMetadata(),passphrase,records});
 assert.ok(!JSON.stringify(bundle).includes('Anotación ficticia'));
 const decoded=await verifyRecoveryPackage(JSON.parse(JSON.stringify(bundle)),passphrase);
 assert.deepEqual([...decoded.records],records);
 await assert.rejects(verifyRecoveryPackage(bundle,'incorrect test passphrase'));
 const changed={...bundle,cipher:(bundle.cipher[0]==='A'?'B':'A')+bundle.cipher.slice(1)};
 await assert.rejects(verifyRecoveryPackage(changed,passphrase));
 await assert.rejects(makeRecoveryPackage({metadata:newKeyMetadata(),passphrase,records:[['rumbo-device-id','secret']]}));
});
