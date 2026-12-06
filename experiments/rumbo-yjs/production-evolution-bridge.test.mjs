import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planEvolution} from './production-evolution-bridge.mjs';
const a='a'.repeat(64),b='b'.repeat(64),vaultId='ab'.repeat(16);
const empty={version:1,real:[],sessions:[],goals:[],draft:{local:true}};
const sample={...empty,real:[{id:'one',context:'Fictional note'}],sessions:[{id:'one',exercises:[]}],goals:[{id:'one',text:'Fictional goal',done:false}]};
const plan=(state,revisions=[],deviceId=a)=>planEvolution({state,revisions,deviceId,vaultId,crypto});
test('diary, sessions and goals transfer separately without replacing a device draft',async()=>{
 const first=await plan(sample);assert.equal(first.outgoing.length,3);
 assert.equal(new Set(first.outgoing.map(r=>r.recordId)).size,3);
 const remote=await plan({...empty,draft:{other:true}},first.outgoing,b);
 for(const k of ['real','sessions','goals'])assert.deepEqual(remote.next[k],sample[k]);
 assert.deepEqual(remote.next.draft,{other:true});assert.equal(remote.outgoing.length,0);
 assert.equal((await plan(first.next,first.outgoing)).outgoing.length,0);
});
test('conflicting diary edits preserve the local entry and other changes arrive',async()=>{
 const first=await plan(sample),remote=await plan(empty,first.outgoing,b);
 const left=await plan({...first.next,real:[{id:'one',context:'Left'}]},first.outgoing);
 const right=await plan({...remote.next,real:[{id:'one',context:'Right'}],goals:[]},first.outgoing,b);
 const merged=await plan(left.next,[...first.outgoing,...left.outgoing,...right.outgoing]);
 assert.deepEqual(merged.next.real,left.next.real);assert.equal(merged.conflicts.length,1);assert.deepEqual(merged.next.goals,[]);
});
