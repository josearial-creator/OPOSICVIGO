import 'fake-indexeddb/auto';
import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptedLocal} from './encrypted-local.mjs';
test('encrypted local snapshot survives reopening without plaintext',async()=>{
 const name='encrypted-synthetic-local',key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const doc=new Y.Doc(),store=await encryptedLocal({doc,key,name});
 doc.getMap('tasks').set('a','PRIVATE SYNTHETIC TASK');await store.flush();await store.close();doc.destroy();
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 const row=await new Promise((resolve,reject)=>{const r=db.transaction('snapshots').objectStore('snapshots').get('current');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 db.close();assert.equal(Buffer.from(row.cipher).includes(Buffer.from('PRIVATE SYNTHETIC TASK')),false);
 const restored=new Y.Doc(),second=await encryptedLocal({doc:restored,key,name});assert.equal(restored.getMap('tasks').get('a'),'PRIVATE SYNTHETIC TASK');await second.close();restored.destroy();
 const wrong=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),unreadable=new Y.Doc();await assert.rejects(encryptedLocal({doc:unreadable,key:wrong,name}));unreadable.destroy();
 const retry=new Y.Doc(),third=await encryptedLocal({doc:retry,key,name});assert.equal(retry.getMap('tasks').get('a'),'PRIVATE SYNTHETIC TASK');await third.close();retry.destroy();
});
