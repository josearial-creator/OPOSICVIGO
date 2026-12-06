import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planModuleArchive,recoverModuleArchive,attachModuleArchive,MODULE_KEYS} from './production-module-archive.mjs';
const deviceId='a'.repeat(64),key='rumbo-organizacion-v1';
const raw=JSON.stringify({version:1,projects:[{id:'p',extra:'é'.repeat(40000)}],reviews:[],plans:[],parks:[],other:{x:1}});
test('fragmented module archive preserves exact source and deterministic retries',async()=>{
 const p=await planModuleArchive({key,raw,deviceId,crypto});
 assert.ok(p.revisions.length>1);
 assert.deepEqual(await recoverModuleArchive([...p.revisions].reverse(),crypto),{key,raw});
 assert.deepEqual(await planModuleArchive({key,raw,deviceId,crypto}),p);
 await assert.rejects(recoverModuleArchive(p.revisions.slice(1),crypto),/Incomplete/);
});
test('all ten sources included; save event queues without replacing original',async()=>{
 assert.equal(MODULE_KEYS.length,10);
 const win=new EventTarget();win.crypto=crypto;
 const queued=[],statuses=[];
 const storage={getItem:k=>k===key?raw:null};
 const bridge=attachModuleArchive({win,storage,session:{queue:async r=>queued.push(r)},deviceId,legacySession:{available:()=>true},onStatus:s=>statuses.push(s)});
 win.dispatchEvent(new Event('rumbo:organization-saved'));await bridge.ready();
 assert.equal(statuses.at(-1).state,'queued');
 assert.deepEqual(await recoverModuleArchive(queued,crypto),{key,raw});
 await bridge.close();
 const n=queued.length;win.dispatchEvent(new Event('rumbo:projects-updated'));await bridge.ready();assert.equal(queued.length,n);
});
test('invalid format retains source and blocks capture',async()=>{
 const win=new EventTarget();win.crypto=crypto;
 const bridge=attachModuleArchive({win,storage:{getItem:k=>k===key?'invalid':null},session:{queue:async()=>{throw Error('Unexpected queue');}},deviceId,legacySession:{available:()=>true}});
 assert.deepEqual(await bridge.capture(),{state:'pending',queued:0,blocked:1});await bridge.close();
});
