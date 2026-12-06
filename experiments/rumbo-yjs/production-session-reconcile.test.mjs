import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planSessionReconciliation} from './production-session-reconcile.mjs';
const a='a'.repeat(64),b='b'.repeat(64),vaultId='ab'.repeat(16);
const row={id:'s1',title:'Fictional',area:'Estudio y oposiciones',date:'2026-12-06',seconds:120,source:'manual'};
const plan=(sessions,revisions=[],checkpoint,deviceId=a)=>planSessionReconciliation({sessions,revisions,checkpoint,deviceId,vaultId,crypto});
test('session travels to second device, retry is idempotent and explicit deletion propagates',async()=>{
 const first=await plan([row]);
 assert.equal(first.outgoing.length,1);
 const received=await plan([],first.outgoing,undefined,b);
 assert.deepEqual(received.sessions,[row]);assert.equal(received.outgoing.length,0);
 const retry=await plan([row],first.outgoing,first.checkpoint);
 assert.equal(retry.outgoing.length,0);
 const del=await plan([],first.outgoing,first.checkpoint);
 assert.equal(del.outgoing[0].deleted,true);
 const remote=await plan([row],[...first.outgoing,...del.outgoing],received.checkpoint,b);
 assert.deepEqual(remote.sessions,[]);
});
test('divergent concurrent changes retain both revisions and local content',async()=>{
 const first=await plan([row]);
 const received=await plan([],first.outgoing,undefined,b);
 const left=await plan([{...row,seconds:180}],first.outgoing,first.checkpoint);
 const right=await plan([{...row,seconds:240}],first.outgoing,received.checkpoint,b);
 const result=await plan(left.sessions,[...first.outgoing,...left.outgoing,...right.outgoing],left.checkpoint);
 assert.deepEqual(result.sessions,left.sessions);assert.equal(result.conflicts.length,1);assert.equal(result.outgoing.length,0);
});
test('initial absence does not delete or resurrect an interrupted own capture',async()=>{
 const first=await plan([row]);
 const result=await plan([],first.outgoing);
 assert.equal(result.conflicts.length,1);assert.deepEqual(result.sessions,[]);assert.equal(result.outgoing.length,0);
});
test('duplicate local identities fail closed',async()=>{
 await assert.rejects(plan([row,row]),/Invalid sessions/);
});
