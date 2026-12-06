import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openBrowserIdentity} from './browser-device.mjs';
import {createBrowserKeyStore} from './browser-key-store.mjs';
import {mountTaskCapture} from './production-task-entry.mjs';
import {openOutbox,pending} from './revision-outbox.mjs';
test('mount requires confirmed key and restores queue after private session reopen',async()=>{
 const indexedDB=new IDBFactory(),vaultId='ab'.repeat(16);
 const win=new EventTarget();win.crypto=crypto;
 const raw=JSON.stringify({version:1,items:[{id:'a',text:'fictional'}],sessions:[],priorityIds:['a']});
 const storage={getItem:k=>k==='rumbo-asistente-v1'?raw:null};
 let available=true;const listeners=new Set(),statuses=[];
 const legacySession={available:()=>available,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);}};
 const set=value=>{available=value;for(const fn of listeners)fn(value);};
 const mounted=mountTaskCapture({win,doc:{},storage,indexedDB,legacySession,vaultId,onStatus:s=>statuses.push(s)});
 try{
  await mounted.ready();assert.equal(statuses.at(-1).state,'pending');
  const identity=await openBrowserIdentity(indexedDB,vaultId,crypto,'production');
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  await createBrowserKeyStore(indexedDB,vaultId,identity.deviceId,'production').save({key,fingerprint:'12'.repeat(8),confirmed:true});
  await mounted.retry();assert.equal(statuses.at(-1).state,'queued');
  const db=await openOutbox(indexedDB,'rumbo-outbox-production-v1-'+vaultId+'-'+identity.deviceId,'production');
  try{
   const before=(await pending(db)).map(x=>x.id);assert.equal(before.length,2);
   set(false);await mounted.ready();set(true);await mounted.ready();
   assert.equal(statuses.at(-1).state,'queued');
   assert.deepEqual((await pending(db)).map(x=>x.id),before);
   assert.equal((await openBrowserIdentity(indexedDB,vaultId,crypto,'production')).deviceId,identity.deviceId);
   assert.equal(storage.getItem('rumbo-asistente-v1'),raw);
  }finally{db.close();}
 }finally{await mounted.close();}
 assert.equal(listeners.size,0);
});
