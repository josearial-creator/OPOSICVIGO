import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planProgress} from './production-progress-bridge.mjs';
const a='a'.repeat(64),b='b'.repeat(64),vaultId='ab'.repeat(16);
const plan=(kind,state,revisions=[],deviceId=a)=>planProgress({kind,state,revisions,deviceId,vaultId,crypto});
test('path progress transfers by day without doubling counts',async()=>{
 const state={version:1,days:{'2026-12-06':{plan:['Example'],counts:{plan:1},difficult:false}}};
 const first=await plan('path',state);
 const remote=await plan('path',{version:1,days:{}},first.outgoing,b);
 assert.deepEqual(remote.next.days,state.days);assert.equal(remote.outgoing.length,0);
 assert.equal((await plan('path',first.next,first.outgoing)).outgoing.length,0);
});
test('preparation keeps independent observations and reference totals',async()=>{
 const unit={unit:'Example',exams:[0],level:1,date:'2026-12-06',notes:''};
 const state={units:[unit],totals:{0:20},updated:null};
 const first=await plan('prep',state);
 const remote=await plan('prep',{units:[],totals:{},updated:'local'},first.outgoing,b);
 assert.deepEqual(remote.next.units,[unit]);assert.deepEqual(remote.next.totals,{0:20});assert.equal(remote.next.updated,'local');
 assert.equal((await plan('prep',first.next,first.outgoing)).outgoing.length,0);
 const left=await plan('prep',{...first.next,totals:{0:30}},first.outgoing);
 const right=await plan('prep',{...remote.next,totals:{0:40}},first.outgoing,b);
 const merged=await plan('prep',left.next,[...first.outgoing,...left.outgoing,...right.outgoing]);
 assert.deepEqual(merged.next.totals,{0:30});assert.equal(merged.conflicts.length,1);
});

test('replica receives favorites and notes without replacing local feed metadata',async()=>{
 const state={records:[{id:'source'}],favorites:['exam-a'],notes:{'exam-a':'Fictional note'},lastSuccess:'source'};
 const first=await plan('replica',state);
 const remote=await plan('replica',{records:[{id:'destination'}],favorites:[],notes:{},lastSuccess:'destination'},first.outgoing,b);
 assert.deepEqual(remote.next.notes,state.notes);assert.deepEqual(remote.next.favorites,state.favorites);
 assert.deepEqual(remote.next.records,[{id:'destination'}]);assert.equal(remote.next.lastSuccess,'destination');
 const removed=await plan('replica',{...first.next,favorites:[]},first.outgoing);
 assert.equal(removed.outgoing.length,1);assert.equal(removed.outgoing[0].deleted,true);
 const received=await plan('replica',remote.next,[...first.outgoing,...removed.outgoing],b);
 assert.deepEqual(received.next.favorites,[]);assert.deepEqual(received.next.notes,state.notes);
});
test('replica concurrent note edits are not silently overwritten',async()=>{
 const first=await plan('replica',{favorites:[],notes:{a:'initial'}});
 const other=await plan('replica',{favorites:[],notes:{}},first.outgoing,b);
 const left=await plan('replica',{...first.next,notes:{a:'left'}},first.outgoing);
 const right=await plan('replica',{...other.next,notes:{a:'right'}},first.outgoing,b);
 const result=await plan('replica',left.next,[...first.outgoing,...left.outgoing,...right.outgoing]);
 assert.deepEqual(result.next.notes,{a:'left'});assert.equal(result.conflicts.length,1);
});
