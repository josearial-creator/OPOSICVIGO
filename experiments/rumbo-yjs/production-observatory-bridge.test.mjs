import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planObservatory} from './production-observatory-bridge.mjs';
const a='a'.repeat(64),b='b'.repeat(64),vaultId='ab'.repeat(16);
const empty={version:1,entries:[],questionnaires:[],hypotheses:[],historySeen:[]};
const state={...empty,entries:[{id:'entry-a',date:'2026-12-06',dimension:'animo',source:'autovaloracion',value:2,evidence:'fictional',context:''}],questionnaires:[{id:'questionnaire-a',date:'2026-12-06',instrument:'WHO-5',total:10}],hypotheses:[{id:'hypothesis-a',text:'Fictional',plan:'Fictional'}],historySeen:['history-'+'c'.repeat(64)+'-animo']};
const plan=(state,revisions=[],deviceId=a)=>planObservatory({state,revisions,deviceId,vaultId,crypto});
test('observatory transfers independent collections and avoids duplicates',async()=>{
 const first=await plan(state);
 assert.equal(first.outgoing.length,4);
 const other=await plan(empty,first.outgoing,b);
 for(const field of ['entries','questionnaires','hypotheses','historySeen'])assert.deepEqual(other.next[field],state[field]);
 assert.equal((await plan(first.next,first.outgoing)).outgoing.length,0);
});
test('observatory concurrent hypothesis updates preserve the local version',async()=>{
 const first=await plan(state),other=await plan(empty,first.outgoing,b);
 const left=await plan({...first.next,hypotheses:[{...state.hypotheses[0],plan:'Left'}]},first.outgoing);
 const right=await plan({...other.next,hypotheses:[{...state.hypotheses[0],plan:'Right'}]},first.outgoing,b);
 const result=await plan(left.next,[...first.outgoing,...left.outgoing,...right.outgoing]);
 assert.deepEqual(result.next.hypotheses,left.next.hypotheses);assert.equal(result.conflicts.length,1);
});
