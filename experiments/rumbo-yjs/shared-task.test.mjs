import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createSharedTask,editSharedTask,sharedTaskStates,resolveSharedTask,validateSharedTask} from './shared-task.mjs';
import {sealRevision} from './revision-envelope.mjs';
import {inspectTestPage} from './private-transfer.mjs';
test('shared task protocol receives encrypted independent edits and resolves them',async()=>{
 const pc='ab'.repeat(32),mobile='cd'.repeat(32),base=createSharedTask(pc,crypto);
 const state=sharedTaskStates([{taskRevision:base}])[0];
 const a=editSharedTask(state,pc,{minutes:30},crypto),b=editSharedTask(state,mobile,{done:true},crypto);
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const updates=[];
 for(const r of [base,b,a]){const e=await sealRevision(r,key,crypto);updates.push({seq:updates.length+1,id:e.id,envelope:Buffer.from(e.bytes).toString('base64')});}
 const result=await inspectTestPage({page:{updates,cursor:3,more:false},after:0,key,crypto});
 const conflict=sharedTaskStates(result.records)[0];assert.equal(conflict.plan.state,'mergeable');
 const resolved=resolveSharedTask(conflict,pc,conflict.plan.parents,undefined,crypto);
 assert.deepEqual(resolved.value,{kind:'synthetic-task-v1',minutes:30,done:true});
 assert.throws(()=>validateSharedTask({...base,value:{...base.value,text:'not allowed'}}),/Invalid synthetic task/);
});
