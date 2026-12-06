import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planRoutines} from './production-routine-bridge.mjs';
const a='a'.repeat(64),b='b'.repeat(64),vaultId='ab'.repeat(16),day='2026-12-06';
const empty={version:1,days:{}},sample={version:1,days:{[day]:{routines:['estudiar'],pauses:[{at:'2026-12-06T08:00:00Z',decision:'seguir'}]}}};
const plan=(state,revisions=[],deviceId=a)=>planRoutines({state,revisions,deviceId,vaultId,crypto});
test('routine days arrive intact and repeated capture is idempotent',async()=>{
 const first=await plan(sample);assert.equal(first.outgoing.length,1);
 const remote=await plan(empty,first.outgoing,b);
 assert.deepEqual(remote.next.days,sample.days);assert.equal(remote.outgoing.length,0);
 assert.equal((await plan(first.next,first.outgoing)).outgoing.length,0);
});
test('conflicting same-day updates preserve local content',async()=>{
 const first=await plan(sample),remote=await plan(empty,first.outgoing,b);
 const left=await plan({...first.next,days:{[day]:{...sample.days[day],routines:['planificar']}}},first.outgoing);
 const right=await plan({...remote.next,days:{[day]:{...sample.days[day],routines:['revisar']}}},first.outgoing,b);
 const result=await plan(left.next,[...first.outgoing,...left.outgoing,...right.outgoing]);
 assert.deepEqual(result.next.days,left.next.days);assert.equal(result.conflicts.length,1);
});
