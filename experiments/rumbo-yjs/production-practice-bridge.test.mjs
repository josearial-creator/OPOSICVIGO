import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planPractice,readPractice} from './production-practice-bridge.mjs';
const a='a'.repeat(64),b='b'.repeat(64);
const entry={version:1,id:'12345678-1234-1234-1234-123456789abc',kind:'return',at:'2026-12-06T08:00:00Z',note:'Fictional'};
const plan=(entries,revisions=[],deviceId=a)=>planPractice({entries,revisions,deviceId,crypto});
test('practice events transfer unchanged without duplicate creation',async()=>{
 const first=await plan([entry]);assert.equal(first.outgoing.length,1);
 const received=await plan([],first.outgoing,b);assert.deepEqual(received.incoming,[entry]);
 assert.equal((await plan([entry],first.outgoing)).outgoing.length,0);
});
test('practice conflicts retain originals',async()=>{
 const first=await plan([entry]),other=await plan([{...entry,note:'Different'}],[],b);
 const result=await plan([entry],[...first.outgoing,...other.outgoing]);
 assert.equal(result.conflicts.length,1);assert.deepEqual(result.incoming,[]);
});
test('practice inventory rejects malformed existing keys',()=>{
 const key='rumbo-practicas-v1/event/'+entry.id;
 assert.deepEqual(readPractice({length:1,key:()=>key,getItem:()=>JSON.stringify(entry)}),[entry]);
 assert.throws(()=>readPractice({length:1,key:()=>key,getItem:()=>'{'}));
});
