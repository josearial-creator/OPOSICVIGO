import test from 'node:test';
import assert from 'node:assert/strict';
import {planResolution,resolveRecord} from './conflict-resolution.mjs';
import {inspectRevisions} from './record-revisions.mjs';
const a={recordId:'task',revisionId:'a',deviceId:'pc',parents:[],value:{text:'initial',done:false},at:'2026-12-05T12:00:00Z'};
const b={...a,revisionId:'b',parents:['a'],value:{text:'edited',done:false}};
const c={...a,revisionId:'c',deviceId:'mobile',parents:['a'],value:{text:'initial',done:true}};
const args={recordId:'task',revisionId:'d',deviceId:'pc',at:a.at,expectedHeads:['b','c']};
test('compatible independent fields merge and keep both ancestors',()=>{
 const revisions=[a,b,c],before=JSON.stringify(revisions);
 const p=planResolution('task',revisions);assert.equal(p.state,'mergeable');
 const d=resolveRecord({...args,revisions});
 assert.deepEqual(d.value,{text:'edited',done:true});assert.deepEqual(d.parents,['b','c']);
 assert.equal(inspectRevisions('task',[...revisions,d]).state,'current');assert.equal(JSON.stringify(revisions),before);
 assert.deepEqual(planResolution('task',[c,b,a]),p);
});
test('overlap and deletion versus edit require explicit choice',()=>{
 const overlap={...c,value:{text:'different',done:false}};
 const deletion={...c,deleted:true,value:undefined};
 for(const branch of [overlap,deletion]){
  const revisions=[a,b,branch];assert.equal(planResolution('task',revisions).state,'manual');
  assert.throws(()=>resolveRecord({...args,revisions}),/Explicit resolution required/);
  const d=resolveRecord({...args,revisions,choice:{deleted:false,value:b.value}});
  assert.deepEqual(d.parents,['b','c']);
 }
});
test('stale head list and missing ancestors cannot resolve',()=>{
 assert.throws(()=>resolveRecord({...args,revisions:[a,b,c],expectedHeads:['b']}),/Conflict changed/);
 assert.equal(planResolution('task',[b,c]).state,'incomplete');
 assert.throws(()=>resolveRecord({...args,revisions:[b,c]}),/Conflict changed/);
});
test('field removal is distinct from null and compatible with unrelated changes',()=>{
 const removed={...b,value:{done:false}},other={...c,value:{text:'initial',done:true}};
 assert.deepEqual(resolveRecord({...args,revisions:[a,removed,other]}).value,{done:true});
 assert.equal(planResolution('task',[a,removed,{...c,value:{text:null,done:false}}]).state,'manual');
});
