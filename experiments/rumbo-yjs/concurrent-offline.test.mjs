import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {sealRevision,openRevision} from './revision-envelope.mjs';
import {openOutbox,enqueue,flushOutbox,pending} from './revision-outbox.mjs';
import {inspectRevisions} from './record-revisions.mjs';
import {planResolution,resolveRecord} from './conflict-resolution.mjs';
const at='2026-12-05T12:00:00Z',recordId='synthetic-note';
const base={recordId,revisionId:'a',deviceId:'pc',parents:[],at,value:{text:'initial',done:false}};
async function scenario(mode,reverse){
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const pc=new IDBFactory(),mobile=new IDBFactory();
 let p=await openOutbox(pc),m=await openOutbox(mobile);
 const rows=new Map();
 const transport={send:async e=>{if(!rows.has(e.id))rows.set(e.id,{...e,seq:rows.size+1});return {id:e.id,seq:rows.get(e.id).seq};}};
 async function receive(){return Promise.all([...rows.values()].map(async e=>(await openRevision(e.bytes,e.id,key,crypto)).revision));}
 await enqueue(p,await sealRevision(base,key,crypto),crypto);await flushOutbox(p,transport);
 const original=await receive();assert.equal(original.length,1);
 const b={...base,revisionId:'b',parents:['a'],value:{text:'PC',done:false}};
 const c={...base,revisionId:'c',deviceId:'mobile',parents:['a'],...(mode==='delete'?{deleted:true,value:undefined}:{value:mode==='overlap'?{text:'Mobile',done:false}:{text:'initial',done:true}})};
 await enqueue(p,await sealRevision(b,key,crypto),crypto);await enqueue(m,await sealRevision(c,key,crypto),crypto);
 for(const db of [p,m])await assert.rejects(flushOutbox(db,{send:async()=>{throw Error('offline');}}),/offline/);
 p.close();m.close();p=await openOutbox(pc);m=await openOutbox(mobile);
 assert.equal((await pending(p)).length,1);assert.equal((await pending(m)).length,1);
 for(const db of reverse?[m,p]:[p,m])await flushOutbox(db,transport);
 const history=await receive();assert.equal(history.length,3);
 assert.equal(inspectRevisions(recordId,history).state,'conflict');
 const plan=planResolution(recordId,history);
 assert.equal(plan.state,mode==='independent'?'mergeable':'manual');
 const args={recordId,revisions:history,expectedHeads:plan.parents,revisionId:'d',deviceId:'pc',at};
 if(mode!=='independent')assert.throws(()=>resolveRecord(args),/Explicit resolution required/);
 const resolved=resolveRecord({...args,...(mode==='independent'?{}:{choice:{deleted:false,value:b.value}})});
 assert.deepEqual(resolved.parents,['b','c']);
 assert.deepEqual(resolved.value,{text:'PC',done:mode==='independent'});
 await enqueue(p,await sealRevision(resolved,key,crypto),crypto);await flushOutbox(p,transport);
 const final=await receive();assert.equal(final.length,4);
 for(const order of [final,[...final].reverse()]){
  const graph=inspectRevisions(recordId,order);assert.equal(graph.state,'current');assert.deepEqual(graph.heads[0],resolved);
 }
 assert.equal((await pending(p)).length,0);assert.equal((await pending(m)).length,0);
 p.close();m.close();
}
for(const mode of ['independent','overlap','delete'])for(const reverse of [false,true])test('encrypted offline conflict '+mode+' reverse='+reverse,()=>scenario(mode,reverse));
