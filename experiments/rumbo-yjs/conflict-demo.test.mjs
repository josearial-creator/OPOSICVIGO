import test from 'node:test';
import assert from 'node:assert/strict';
import {demoHistory,demoState,demoResolve} from './conflict-demo.mjs';
test('demo independent changes retain both revisions',()=>{
 const h=demoHistory('independent'),{plan}=demoState(h),r=demoResolve(h,plan.parents);
 assert.equal(h.length,3);assert.equal(r.length,4);assert.deepEqual(r[3].parents,['b','c']);assert.deepEqual(r[3].value,{text:'Estudiar 30 minutos',done:true});
});
test('demo overlap requires explicit choice; deletion can be retained',()=>{
 for(const mode of ['overlap','delete']){
  const h=demoHistory(mode),{plan}=demoState(h);assert.equal(plan.state,'manual');
  assert.throws(()=>demoResolve(h,plan.parents),/Explicit resolution required/);
  const r=demoResolve(h,plan.parents,{deleted:true});assert.equal(demoState(r).graph.state,'deleted');assert.equal(r.length,4);
 }
});
