import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createDeviceIdentity,createDeviceChallenge,signDeviceChallenge,verifyDeviceChallenge} from './device-identity.mjs';
test('independent device identities prove possession with nonexportable keys',async()=>{
 const a=await createDeviceIdentity(crypto),b=await createDeviceIdentity(crypto);
 assert.notEqual(a.deviceId,b.deviceId);assert.equal(a.privateKey.extractable,false);
 assert.equal('d' in a.publicJwk,false);
 const challenge=createDeviceChallenge({vaultId:'ab'.repeat(16),deviceId:a.deviceId,crypto});
 const signature=await signDeviceChallenge({identity:a,challenge,crypto});
 const args={challenge,publicJwk:a.publicJwk,signature,crypto};
 assert.equal(await verifyDeviceChallenge(args),true);
 assert.equal(await verifyDeviceChallenge({...args,publicJwk:b.publicJwk}),false);
 assert.equal(await verifyDeviceChallenge({...args,challenge:{...challenge,vaultId:'cd'.repeat(16)}}),false);
 const next=createDeviceChallenge({vaultId:challenge.vaultId,deviceId:a.deviceId,crypto});
 assert.equal(await verifyDeviceChallenge({...args,challenge:next}),false);
 await assert.rejects(signDeviceChallenge({identity:b,challenge,crypto}));
});
