import 'fake-indexeddb/auto';
import * as Y from 'yjs';
import {IndexeddbPersistence} from 'y-indexeddb';
import test from 'node:test';
import assert from 'node:assert/strict';
async function open(name){const doc=new Y.Doc();const db=new IndexeddbPersistence(name,doc);await db.whenSynced;return {doc,db};}
async function close({doc,db}){await db.destroy();doc.destroy();}
test('local edits survive reopening and synchronize with another device',async()=>{
 const pc=await open('synthetic-pc'),mobile=await open('synthetic-mobile');
 try{
  pc.doc.getMap('tasks').set('a','Tarea ficticia A');
  Y.applyUpdate(mobile.doc,Y.encodeStateAsUpdate(pc.doc));
  mobile.doc.getMap('tasks').set('b','Tarea ficticia B sin conexión');
  // Wait for the database transaction explicitly before simulating a clean shutdown.
  const connection=await mobile.db._db;const tx=connection.transaction(['updates'],'readonly');await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
  await close(mobile);
  const reopened=await open('synthetic-mobile');
  try{
   assert.equal(reopened.doc.getMap('tasks').get('b'),'Tarea ficticia B sin conexión');
   Y.applyUpdate(pc.doc,Y.encodeStateAsUpdate(reopened.doc,Y.encodeStateVector(pc.doc)));
   Y.applyUpdate(reopened.doc,Y.encodeStateAsUpdate(pc.doc,Y.encodeStateVector(reopened.doc)));
   assert.deepEqual(pc.doc.getMap('tasks').toJSON(),reopened.doc.getMap('tasks').toJSON());
  }finally{await reopened.db.clearData();reopened.doc.destroy();}
 }finally{await pc.db.clearData();pc.doc.destroy();}
});
