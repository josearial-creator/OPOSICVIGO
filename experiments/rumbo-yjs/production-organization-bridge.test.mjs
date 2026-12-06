import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {planOrganization} from './production-organization-bridge.mjs';
const a='a'.repeat(64),b='b'.repeat(64),vaultId='ab'.repeat(16);
const empty={version:1,projects:[],reviews:[],plans:[],parks:[],extra:{keep:true}};
const sample={...empty,projects:[{id:'p',name:'Fictional'}],reviews:[{date:'2026-12-06',achieved:'Fictional'}],plans:[{week:'2026-11-30',focus:'Fictional'}],parks:[{id:'p',title:'Fictional'}]};
const plan=(state,revisions=[],deviceId=a)=>planOrganization({state,revisions,deviceId,vaultId,crypto});
test('organization preserves four collections, separates identities, and retries idempotently',async()=>{
 const first=await plan(sample);assert.equal(first.outgoing.length,4);
 assert.equal(new Set(first.outgoing.map(r=>r.recordId)).size,4);
 const remote=await plan(empty,first.outgoing,b);
 for(const k of ['projects','reviews','plans','parks'])assert.deepEqual(remote.next[k],sample[k]);
 assert.deepEqual(remote.next.extra,empty.extra);
 assert.equal(remote.outgoing.length,0);
 assert.equal((await plan(first.next,first.outgoing)).outgoing.length,0);
});
test('concurrent project edits remain unresolved while other records arrive',async()=>{
 const first=await plan(sample),remote=await plan(empty,first.outgoing,b);
 const left=await plan({...first.next,projects:[{id:'p',name:'Left'}]},first.outgoing);
 const right=await plan({...remote.next,projects:[{id:'p',name:'Right'}],parks:[]},first.outgoing,b);
 const merged=await plan(left.next,[...first.outgoing,...left.outgoing,...right.outgoing]);
 assert.deepEqual(merged.next.projects,left.next.projects);assert.equal(merged.conflicts.length,1);
 assert.deepEqual(merged.next.parks,[]);
});
