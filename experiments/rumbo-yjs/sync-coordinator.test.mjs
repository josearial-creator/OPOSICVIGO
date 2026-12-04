import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {webcrypto as crypto} from 'node:crypto';
import {openOutbox,enqueue,pending} from './revision-outbox.mjs';
import {sealRevision} from './revision-envelope.mjs';
import {createCoordinator,startCoordinator} from './sync-coordinator.mjs';
async function fixture(){
 const outbox=await openOutbox(new IDBFactory());
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const envelope=await sealRevision({recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'synthetic'},at:'2026-12-04T17:00:00Z'},key,crypto);
 await enqueue(outbox,envelope,crypto);
 return {outbox,key};
}
test('offline retains queue; reconnect sends and pulls',async()=>{
 const f=await fixture();let online=false,sends=0,pulls=0;
 const c=createCoordinator({...f,online:()=>online,transport:{send:async e=>{sends++;return {id:e.id,seq:1};},pull:async()=>{pulls++;return {cursor:1,more:false};}}});
 assert.equal((await c.tick()).state,'offline');assert.equal((await pending(f.outbox)).length,1);
 online=true;assert.equal((await c.tick()).state,'synced');assert.equal(sends,1);assert.equal(pulls,1);assert.equal((await pending(f.outbox)).length,0);f.outbox.close();
});
test('failed send retains queue and respects retry delay',async()=>{
 const f=await fixture();let now=1000,fail=true,sends=0;
 const c=createCoordinator({...f,online:()=>true,clock:()=>now,transport:{send:async e=>{sends++;if(fail)throw Error('offline');return {id:e.id,seq:1};},pull:async()=>({cursor:1,more:false})}});
 assert.deepEqual(await c.tick(),{state:'retry',retryAt:2000});
 assert.equal((await c.tick()).state,'retry');assert.equal(sends,1);
 assert.equal((await pending(f.outbox)).length,1);
 now=2000;fail=false;assert.equal((await c.tick()).state,'synced');assert.equal(sends,2);f.outbox.close();
});
test('simultaneous ticks share one operation; remaining pages report pending',async()=>{
 const f=await fixture();let pulls=0;
 const c=createCoordinator({...f,online:()=>true,transport:{send:async e=>({id:e.id,seq:1}),pull:async()=>{pulls++;return {cursor:1,more:true};}}});
 const a=c.tick(),b=c.tick();assert.equal(a,b);assert.equal((await a).state,'pending');assert.equal(pulls,1);
 c.stop();assert.equal((await c.tick()).state,'stopped');f.outbox.close();
});
test('scheduler registers and removes online event and timer',()=>{
 const events=new EventTarget();let ticks=0,stops=0,callback,cleared=false;
 const cleanup=startCoordinator({tick(){ticks++;},stop(){stops++;}},{events,setIntervalFn:fn=>{callback=fn;return 7;},clearIntervalFn:id=>{assert.equal(id,7);cleared=true;}});
 assert.equal(ticks,1);events.dispatchEvent(new Event('online'));callback();assert.equal(ticks,3);
 cleanup();events.dispatchEvent(new Event('online'));assert.equal(ticks,3);assert.equal(stops,1);assert.equal(cleared,true);
});
