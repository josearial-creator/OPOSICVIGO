import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {generateRecoveryCode,transferKey,makeTestRecord,readTestPage} from './private-transfer.mjs';
test('independent device keys decrypt synthetic page and reject wrong code or tampering',async()=>{
 const code=generateRecoveryCode(crypto),vaultId='ab'.repeat(16);
 const a=await transferKey(code,vaultId,crypto),b=await transferKey(code,vaultId,crypto);
 const record=await makeTestRecord({key:a,deviceId:'device-a',crypto});
 const page={updates:[{seq:1,id:record.id,envelope:Buffer.from(record.bytes).toString('base64')}],cursor:1,more:false};
 const result=await readTestPage({page,after:0,key:b,crypto});
 assert.match(result[0].label,/^PRUEBA-/);
 const wrong=await transferKey(generateRecoveryCode(crypto),vaultId,crypto);
 await assert.rejects(readTestPage({page,after:0,key:wrong,crypto}));
 await assert.rejects(readTestPage({page:{...page,cursor:2},after:0,key:b,crypto}));
 await assert.rejects(readTestPage({page:{...page,updates:[{...page.updates[0],id:'0'.repeat(64)}]},after:0,key:b,crypto}));
});