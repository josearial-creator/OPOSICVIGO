import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openEncryptedRevisionStore} from './encrypted-revision-store.mjs';
const name='rumbo-encrypted-revisions-v1-'+'ab'.repeat(16)+'-'+'cd'.repeat(32);
const makeKey=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const a={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'private-test-marker'},at:'2026-12-04T17:00:00Z'};
function page(expectedCursor,revision){
 const seq=expectedCursor+1,id=seq.toString(16).padStart(64,'0');
 return {expectedCursor,page:{updates:[{seq,id}],cursor:seq,more:false},decoded:[{envelopeId:id,revision}]};
}
async function raw(indexedDB){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('encrypted'),r=tx.objectStore('encrypted').get('current');tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);});}finally{db.close();}
}
test('encrypted snapshot restores cursor and records and contains no plaintext fields',async()=>{
 const indexedDB=new IDBFactory(),key=await makeKey(),opts={indexedDB,key,name,crypto};
 let s=await openEncryptedRevisionStore(opts);await s.commit(page(0,a));s.close();
 const saved=await raw(indexedDB);assert.deepEqual(Object.keys(saved).sort(),['cipher','generation','iv','version']);assert.equal(saved.iv.length,12);
 assert.ok(!Buffer.from(saved.cipher).includes(Buffer.from('private-test-marker')));
 s=await openEncryptedRevisionStore(opts);assert.equal((await s.read()).cursor,1);assert.deepEqual((await s.read()).revisions[0].value,a.value);s.close();
 await assert.rejects(openEncryptedRevisionStore({...opts,key:await makeKey()}));
});
test('failed revision leaves previous encrypted snapshot intact',async()=>{
 const indexedDB=new IDBFactory(),key=await makeKey(),s=await openEncryptedRevisionStore({indexedDB,key,name,crypto});
 await s.commit(page(0,a));const before=await raw(indexedDB);
 await assert.rejects(s.commit(page(1,{...a,value:{text:'different'}})),/collision/);
 assert.deepEqual(await raw(indexedDB),before);s.close();
});
test('concurrent writers cannot overwrite each other',async()=>{
 const indexedDB=new IDBFactory(),key=await makeKey(),opts={indexedDB,key,name,crypto};
 const s=await openEncryptedRevisionStore(opts),other=await openEncryptedRevisionStore(opts);
 await s.commit(page(0,a));
 const results=await Promise.allSettled([s.commit(page(1,{...a,revisionId:'b',parents:['a']})),other.commit(page(1,{...a,revisionId:'c',parents:['a']}))]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal((await s.read()).cursor,2);s.close();other.close();
});
test('rejects invalid namespace and extractable keys',async()=>{
 const indexedDB=new IDBFactory(),key=await makeKey();
 await assert.rejects(openEncryptedRevisionStore({indexedDB,key,name:'rumbo-production',crypto}),/name/);
 const unsafe=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);
 await assert.rejects(openEncryptedRevisionStore({indexedDB,key:unsafe,name,crypto}),/key/);
});
