import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {verifyLocalMigration} from './verify-local-migration.mjs';
const a='rumbo-asistente-v1',b='rumbo-organizacion-v1';
const storage=values=>({getItem:key=>values[key]??null});
const original={[a]:JSON.stringify({version:1,items:[],sessions:[],priorityIds:['a'],timer:{started:1},energy:'media'}),[b]:JSON.stringify({version:1,projects:[],reviews:[],plans:[],parks:[{id:'p'}]})};
test('complete byte-identical recovery includes secondary fields',async()=>{
 const r=await verifyLocalMigration({source:storage(original),target:storage({...original}),crypto});
 assert.equal(r.complete,true);assert.equal(r.sourceCount,2);assert.equal(r.targetCount,2);assert.equal(r.automaticCutover,false);
});
test('same count cannot hide changed priorities or missing fields',async()=>{
 const target={...original,[a]:JSON.stringify({...JSON.parse(original[a]),priorityIds:[]})};
 const r=await verifyLocalMigration({source:storage(original),target:storage(target),crypto});
 assert.equal(r.complete,false);assert.equal(r.sourceCount,r.targetCount);assert.equal(r.rows.find(x=>x.key===a).status,'different');
});
test('missing and unexpected stores are not considered complete',async()=>{
 const r=await verifyLocalMigration({source:storage(original),target:storage({[a]:original[a],'rumbo-replica-v1':'{}'}),crypto});
 assert.equal(r.complete,false);assert.equal(r.rows.find(x=>x.key===b).status,'missing');assert.equal(r.rows.find(x=>x.key==='rumbo-replica-v1').status,'unexpected');
});
test('concurrent changes invalidate comparison',async()=>{
 let reads=0;
 const source={getItem:k=>k===a?(++reads===1?original[a]:'{}'):original[k]??null};
 const r=await verifyLocalMigration({source,target:storage(original),crypto});
 assert.equal(r.unchanged,false);assert.equal(r.complete,false);
});
