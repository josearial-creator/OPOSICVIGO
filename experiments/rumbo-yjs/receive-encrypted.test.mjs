import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openRevisionStore,readRevisionStore} from './revision-store.mjs';
import {sealRevision} from './revision-envelope.mjs';
import {receiveEncryptedPage} from './receive-encrypted.mjs';
const a={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'initial'},at:'2026-12-04T17:00:00Z'};
const b={...a,revisionId:'b',parents:['a'],value:{text:'pc edit'}};
const c={...a,revisionId:'c',parents:['a'],deviceId:'mobile',value:{text:'mobile edit'}};
const key=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
async function row(seq,r,k){const {bytes,id}=await sealRevision(r,k,crypto);return {seq,id,envelope:Buffer.from(bytes).toString('base64')};}
const page=(updates,cursor=updates.at(-1)?.seq??0)=>({updates,cursor,more:false});
test('two isolated stores converge after encrypted delivery and reconnection',async()=>{
 const k=await key(),factory1=new IDBFactory(),factory2=new IDBFactory();
 const pc=await openRevisionStore(factory1);let mobile=await openRevisionStore(factory2);
 const rows=await Promise.all([row(1,a,k),row(2,b,k),row(3,c,k)]);
 await receiveEncryptedPage({db:pc,page:page(rows.slice(0,2)),key:k,crypto});
 await receiveEncryptedPage({db:mobile,page:page(rows.slice(0,1)),key:k,crypto});
 mobile.close();mobile=await openRevisionStore(factory2);
 const x=await receiveEncryptedPage({db:pc,page:page(rows.slice(2)),key:k,crypto});
 const y=await receiveEncryptedPage({db:mobile,page:page(rows.slice(1)),key:k,crypto});
 assert.deepEqual(x.records,y.records);assert.equal(x.records[0].state,'conflict');
 assert.deepEqual(await readRevisionStore(pc),await readRevisionStore(mobile));
 pc.close();mobile.close();
});
test('one damaged envelope prevents entire page from committing',async()=>{
 const k=await key(),db=await openRevisionStore(new IDBFactory());
 await receiveEncryptedPage({db,page:page([await row(1,a,k)]),key:k,crypto});
 const before=await readRevisionStore(db),good=await row(2,b,k),bad=await row(3,c,k);
 const bytes=Buffer.from(bad.envelope,'base64');bytes[15]^=1;bad.envelope=bytes.toString('base64');
 await assert.rejects(receiveEncryptedPage({db,page:page([good,bad]),key:k,crypto}));
 assert.deepEqual(await readRevisionStore(db),before);db.close();
});
test('wrong key leaves cursor and store unchanged',async()=>{
 const db=await openRevisionStore(new IDBFactory()),k=await key();
 await assert.rejects(receiveEncryptedPage({db,page:page([await row(1,a,k)]),key:await key(),crypto}));
 assert.deepEqual(await readRevisionStore(db),{cursor:0,revisions:[]});db.close();
});
