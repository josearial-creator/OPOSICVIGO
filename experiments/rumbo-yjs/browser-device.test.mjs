import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openBrowserIdentity} from './browser-device.mjs';
import {createDeviceChallenge,signDeviceChallenge,verifyDeviceChallenge} from './device-identity.mjs';
test('identity persists across opening and concurrent initialization',async()=>{
 const db=new IDBFactory(),vaultId='ab'.repeat(16);
 const [a,b]=await Promise.all([openBrowserIdentity(db,vaultId,crypto),openBrowserIdentity(db,vaultId,crypto)]);
 assert.equal(a.deviceId,b.deviceId);
 const c=await openBrowserIdentity(db,vaultId,crypto);
 assert.equal(c.deviceId,a.deviceId);assert.equal(c.privateKey.extractable,false);
 const challenge=createDeviceChallenge({vaultId,deviceId:c.deviceId,crypto});
 assert.equal(await verifyDeviceChallenge({challenge,publicJwk:a.publicJwk,signature:await signDeviceChallenge({identity:c,challenge,crypto}),crypto}),true);
 assert.notEqual((await openBrowserIdentity(db,'cd'.repeat(16),crypto)).deviceId,a.deviceId);
});

test('production identity persists separately and refuses laboratory vault',async()=>{
 const db=new IDBFactory(),vaultId='ab'.repeat(16);
 const lab=await openBrowserIdentity(db,vaultId,crypto);
 const prod=await openBrowserIdentity(db,vaultId,crypto,'production');
 assert.notEqual(prod.deviceId,lab.deviceId);
 assert.equal((await openBrowserIdentity(db,vaultId,crypto,'production')).deviceId,prod.deviceId);
 assert.equal((await openBrowserIdentity(db,vaultId,crypto)).deviceId,lab.deviceId);
 await assert.rejects(openBrowserIdentity(db,'2f00d20f3309469b805214137f9fead8',crypto,'production'),/Laboratory vault/);
});
