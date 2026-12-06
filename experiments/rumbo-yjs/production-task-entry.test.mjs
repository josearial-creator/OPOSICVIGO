import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {openBrowserIdentity} from './browser-device.mjs';
import {createBrowserKeyStore} from './browser-key-store.mjs';
import {mountTaskCapture,provisionTaskDevice} from './production-task-entry.mjs';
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

test('local provisioning confirms recovery code and never replaces an existing key',async()=>{
 const indexedDB=new IDBFactory(),vaultId='cd'.repeat(16);
 let available=true;
 const legacySession={available:()=>available};
 const code='R1-'+ 'ab'.repeat(32),other='R1-'+ 'ef'.repeat(32);
 const args={indexedDB,crypto,legacySession,vaultId,code,confirmation:code};
 await assert.rejects(provisionTaskDevice({...args,confirmation:other}),/confirmation/);
 const first=await provisionTaskDevice(args);
 const identity=await openBrowserIdentity(indexedDB,vaultId,crypto,'production');
 const store=createBrowserKeyStore(indexedDB,vaultId,identity.deviceId,'production');
 const initial=await store.load();
 assert.equal(initial.confirmed,true);assert.equal(initial.key.extractable,false);
 assert.equal(initial.fingerprint,first.fingerprint);
 assert.deepEqual(await provisionTaskDevice(args),first);
 await assert.rejects(provisionTaskDevice({...args,code:other,confirmation:other}),/Existing key preserved/);
 await assert.rejects(store.initialize(initial));
 assert.equal((await store.load()).fingerprint,first.fingerprint);
 const iv=crypto.getRandomValues(new Uint8Array(12)),plain=new TextEncoder().encode('fictional');
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},initial.key,plain);
 assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv},(await store.load()).key,encrypted)),plain);
 available=false;await assert.rejects(provisionTaskDevice(args),/Private session required/);
});

test('mounted production candidate archives organization saves with confirmed local key',async()=>{
 const indexedDB=new IDBFactory(),vaultId='ab'.repeat(16),win=new EventTarget();win.crypto=crypto;
 const identity=await openBrowserIdentity(indexedDB,vaultId,crypto,'production');
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 await createBrowserKeyStore(indexedDB,vaultId,identity.deviceId,'production').save({key,fingerprint:'12'.repeat(8),confirmed:true});
 let raw=JSON.stringify({version:1,projects:[{id:'p',name:'fictional'}],reviews:[],plans:[],parks:[]});
 const storage={getItem:k=>k==='rumbo-organizacion-v1'?raw:null};
 const mounted=mountTaskCapture({win,doc:{},storage,indexedDB,legacySession:{available:()=>true,subscribe:()=>()=>{}},vaultId});
 const db=await openOutbox(indexedDB,'rumbo-outbox-production-v1-'+vaultId+'-'+identity.deviceId,'production');
 try{
  await mounted.ready();assert.equal((await pending(db)).length,1);
  raw=JSON.stringify({...JSON.parse(raw),projects:[{id:'p',name:'edited'}]});
  win.dispatchEvent(new Event('rumbo:projects-updated'));await mounted.retry();
  assert.equal((await pending(db)).length,2);
  await mounted.retry();assert.equal((await pending(db)).length,2);
 }finally{await mounted.close();db.close();}
});
