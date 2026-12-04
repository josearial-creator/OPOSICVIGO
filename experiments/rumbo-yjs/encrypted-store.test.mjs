import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openEncryptedStore,readCiphertext,readEncryptedStore,commitEncryptedPage} from './encrypted-store.mjs';
const key=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const a={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'synthetic only'},at:'2026-12-04T17:00:00Z'};
function args(key,expectedCursor,seq,revision){const id=seq.toString(16).padStart(64,'0');return {key,crypto,expectedCursor,page:{updates:[{seq,id}],cursor:seq,more:false},decoded:[{envelopeId:id,revision}]};}
test('only ciphertext persists and can be reopened using the correct key',async()=>{
 const factory=new IDBFactory(),k=await key();let db=await openEncryptedStore(factory);
 await commitEncryptedPage(db,args(k,0,1,a));
 const raw=await readCiphertext(db);
 assert.deepEqual(Object.keys(raw).sort(),['cipher','iv','version']);
 assert.equal(raw.iv.length,12);db.close();
 db=await openEncryptedStore(factory);
 assert.equal((await readEncryptedStore(db,k,crypto)).revisions[0].value.text,'synthetic only');
 await assert.rejects(readEncryptedStore(db,await key(),crypto));
 db.close();
});
test('wrong key or invalid revision cannot overwrite encrypted state',async()=>{
 const db=await openEncryptedStore(new IDBFactory()),k=await key();
 await commitEncryptedPage(db,args(k,0,1,a));const before=await readCiphertext(db);
 await assert.rejects(commitEncryptedPage(db,args(await key(),1,2,{...a,revisionId:'b'})));
 await assert.rejects(commitEncryptedPage(db,args(k,1,2,{...a,value:{text:'collision'}})),/collision/);
 assert.deepEqual(await readCiphertext(db),before);db.close();
});
test('competing commits cannot overwrite each other',async()=>{
 const factory=new IDBFactory(),db=await openEncryptedStore(factory),other=await openEncryptedStore(factory),k=await key();
 await commitEncryptedPage(db,args(k,0,1,a));
 const results=await Promise.allSettled([commitEncryptedPage(db,args(k,1,2,{...a,revisionId:'b',parents:['a']})),commitEncryptedPage(other,args(k,1,3,{...a,revisionId:'c',parents:['a']}))]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.equal((await readEncryptedStore(db,k,crypto)).revisions.length,2);
 db.close();other.close();
});
test('production database name rejected',async()=>{await assert.rejects(openEncryptedStore(new IDBFactory(),'rumbo-production'),/isolated/);});
