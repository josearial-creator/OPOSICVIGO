import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {createDeviceIdentity} from './device-identity.mjs';
import {createBrowserKeyStore} from './browser-key-store.mjs';
import {openProductionSession} from './production-session.mjs';
import {attachTaskBridge} from './production-task-bridge.mjs';
import {openOutbox,pending} from './revision-outbox.mjs';
import {readFile} from 'node:fs/promises';
const key='rumbo-asistente-v1',vaultId='ab'.repeat(16);
test('real assistant event queues encrypted capture, retries after reopen without duplicates',async()=>{
 const source=await readFile(new URL('../../docs/rumbo/asistente.js',import.meta.url),'utf8');
 assert.match(source,/localStorage\.setItem\(KEY,raw\);savedRaw=raw;\s*window\.dispatchEvent\(new Event\('rumbo:assistant-changed'\)\)/);
 const indexedDB=new IDBFactory(),identity=await createDeviceIdentity(crypto);
 const encryptionKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 await createBrowserKeyStore(indexedDB,vaultId,identity.deviceId,'production').save({key:encryptionKey,fingerprint:'12'.repeat(8),confirmed:true});
 const options={indexedDB,identity,vaultId,baseUrl:'https://rumbo-private-sync.jose-arial.workers.dev',crypto,online:()=>false,fetcher:()=>{throw Error('Network forbidden');}};
 const win=new EventTarget(),statuses=[];
 let raw=JSON.stringify({version:1,items:[{id:'a',text:'fictional'}],sessions:[],priorityIds:['a'],energy:'media'});
 const storage={getItem:k=>k===key?raw:null},legacySession={available:()=>true};
 let session=await openProductionSession(options);
 const connect=()=>attachTaskBridge({win,storage,session,deviceId:identity.deviceId,legacySession,onStatus:s=>statuses.push(s)});
 let bridge=connect();
 win.dispatchEvent(new Event('rumbo:assistant-changed'));await bridge.ready();
 assert.equal(statuses.at(-1).state,'queued');
 await bridge.close();await session.close();
 const db=await openOutbox(indexedDB,'rumbo-outbox-production-v1-'+vaultId+'-'+identity.deviceId,'production');
 try{
  const before=await pending(db);assert.equal(before.length,2);
  session=await openProductionSession(options);bridge=connect();
  await bridge.capture();assert.deepEqual((await pending(db)).map(x=>x.id),before.map(x=>x.id));
  raw=JSON.stringify({version:1,items:[{id:'a',text:'x'.repeat(66000)}],sessions:[]});const original=raw;
  win.dispatchEvent(new Event('rumbo:assistant-changed'));await bridge.ready();
  assert.equal(statuses.at(-1).reason,'size');assert.equal(raw,original);assert.equal((await pending(db)).length,2);
 }finally{await bridge.close();await session.close();db.close();}
});
