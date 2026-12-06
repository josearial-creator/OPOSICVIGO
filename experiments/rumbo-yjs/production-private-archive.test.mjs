import test from 'node:test';
import assert from 'node:assert/strict';
import {capturePrivateBlobs,restorePrivateBlob} from './production-private-archive.mjs';
const key='rumbo-observatorio-encrypted-v1';
const blob=JSON.stringify({version:1,salt:'A'.repeat(22)+'==',iv:'A'.repeat(16),cipher:'A'.repeat(100000)});
const storage={getItem:k=>k===key?blob:null};
test('large encrypted blob round trips exactly without decrypting or writing',async()=>{
 const [a]=await capturePrivateBlobs(storage);assert.equal(a.parts.length,3);assert.equal(await restorePrivateBlob(a),blob);
 assert.ok(a.parts.every(p=>p.data.length<=48000));
});
test('missing, swapped or altered fragments reject',async()=>{
 const [a]=await capturePrivateBlobs(storage);
 await assert.rejects(restorePrivateBlob({...a,parts:a.parts.slice(1)}));
 await assert.rejects(restorePrivateBlob({...a,parts:[a.parts[1],a.parts[0],a.parts[2]]}));
 const b=structuredClone(a);b.parts[0].data='B'+b.parts[0].data.slice(1);await assert.rejects(restorePrivateBlob(b),/digest/);
});
test('draft format and absent sources preserve meaning',async()=>{
 const draft=blob.replace('"version":1','"format":2');
 const [a]=await capturePrivateBlobs({getItem:k=>k==='rumbo-mi-espacio-draft-v1'?draft:null});
 assert.equal(await restorePrivateBlob(a),draft);
 assert.deepEqual(await capturePrivateBlobs({getItem:()=>null}),[]);
});

test('restored archive SHA-256 equals independently computed original digest',async()=>{
 const {createHash}=await import('node:crypto');
 const [archive]=await capturePrivateBlobs(storage);
 const restored=await restorePrivateBlob(archive);
 const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
 assert.equal(digest(restored),digest(blob));assert.equal(archive.digest,digest(blob));
});
