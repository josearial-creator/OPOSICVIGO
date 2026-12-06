import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planTrainingArchive,attachTrainingArchive} from './production-training-archive.mjs';
const a='a'.repeat(64),b='b'.repeat(64);
const entry={version:1,id:'12345678-1234-1234-1234-123456789abc',date:'2026-12-06T08:00:00Z',salt:'YWJjZA==',iv:'YWJjZA==',cipher:'YWJjZA=='};
const plan=(entries,revisions=[],deviceId=a)=>planTrainingArchive({entries,revisions,deviceId,crypto});
test('training archive preserves original encrypted envelope and avoids duplicates',async()=>{
 const first=await plan([entry]);assert.equal(first.outgoing.length,1);
 assert.deepEqual((await plan([],first.outgoing,b)).incoming,[entry]);
 assert.equal((await plan([entry],first.outgoing)).outgoing.length,0);
});
test('training archive does not emit a deletion when the legacy server no longer lists a record',async()=>{
 const first=await plan([entry]);const next=await plan([],first.outgoing);
 assert.equal(next.outgoing.length,0);
 const win=new EventTarget();win.crypto=crypto;win.RumboTrainingArchive={read:()=>[],matches:()=>true};
 const bridge=attachTrainingArchive({win,session:{readWithQueued:async()=>({revisions:first.outgoing}),queue:async()=>{throw Error('Unexpected write');}},deviceId:a,legacySession:{available:()=>true}});
 const status=await bridge.capture();assert.equal(status.archivalOnly,true);assert.equal(status.queued,0);await bridge.close();
});
test('conflicting ciphertext for the same training identifier is preserved as conflict',async()=>{
 const first=await plan([entry]),other=await plan([{...entry,cipher:'ZWZnaA=='}],[],b);
 const result=await plan([entry],[...first.outgoing,...other.outgoing]);
 assert.equal(result.conflicts.length,1);assert.equal(result.outgoing.length,0);
});
