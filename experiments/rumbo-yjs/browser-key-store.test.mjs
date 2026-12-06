import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {createBrowserKeyStore} from './browser-key-store.mjs';
test('nonextractable key survives reopening, isolated by device, removable',async()=>{
 const db=new IDBFactory(),vault='ab'.repeat(16),id='cd'.repeat(32);
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const store=createBrowserKeyStore(db,vault,id);
 assert.equal(await store.load(),null);
 await store.save({key,fingerprint:'12'.repeat(8),confirmed:true,recoveryCode:'never store'});
 const reopened=createBrowserKeyStore(db,vault,id),saved=await reopened.load();
 assert.equal(saved.key.extractable,false);assert.equal(saved.confirmed,true);assert.equal('recoveryCode' in saved,false);
 const iv=crypto.getRandomValues(new Uint8Array(12)),plain=new Uint8Array([1,2,3]);
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain);
 assert.deepEqual(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv},saved.key,cipher)),plain);
 assert.equal(await createBrowserKeyStore(db,vault,'ef'.repeat(32)).load(),null);
 await reopened.remove();assert.equal(await store.load(),null);
});

test('production key store never loads or removes laboratory key material',async()=>{
 const db=new IDBFactory(),vault='ab'.repeat(16),id='cd'.repeat(32);
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const lab=createBrowserKeyStore(db,vault,id),prod=createBrowserKeyStore(db,vault,id,'production');
 await lab.save({key,fingerprint:'12'.repeat(8),confirmed:true});
 assert.equal(await prod.load(),null);
 await prod.save({key,fingerprint:'34'.repeat(8),confirmed:true});
 assert.equal((await lab.load()).fingerprint,'12'.repeat(8));
 await prod.remove();assert.equal(await prod.load(),null);assert.ok(await lab.load());
});
