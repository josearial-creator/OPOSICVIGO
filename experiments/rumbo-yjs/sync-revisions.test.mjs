import test from 'node:test';
import assert from 'node:assert/strict';
import {stagePage} from './sync-revisions.mjs';
const a={recordId:'task-1',revisionId:'a',deviceId:'pc',parents:[],value:{text:'initial'},at:'2026-12-04T17:00:00Z'};
const b={...a,revisionId:'b',parents:['a'],value:{text:'pc'}};
const c={...a,revisionId:'c',parents:['a'],deviceId:'mobile',value:{text:'mobile'}};
const row=(seq,r)=>({seq,id:seq.toString(16).padStart(64,'0'),r});
function args(stored,cursor,rows,more=false){return {stored,cursor,page:{updates:rows.map(({seq,id})=>({seq,id})),cursor:rows.at(-1)?.seq??cursor,more},decoded:rows.map(({id,r})=>({envelopeId:id,revision:r}))};}
test('stages concurrent changes without overwriting original store',()=>{
 const input=args([a,b],2,[row(3,c)]);
 const before=JSON.stringify(input);const result=stagePage(input);
 assert.equal(result.cursor,3);assert.equal(result.records[0].state,'conflict');assert.equal(result.revisions.length,3);assert.equal(JSON.stringify(input),before);
});
test('deduplicates replayed revision at a new envelope sequence',()=>{
 const result=stagePage(args([a],1,[row(2,a)]));assert.equal(result.revisions.length,1);assert.equal(result.cursor,2);
});
test('out-of-order ancestors are incomplete until received',()=>{
 const first=stagePage(args([],0,[row(1,b)],true));assert.equal(first.records[0].state,'incomplete');
 const next=stagePage(args(first.revisions,first.cursor,[row(2,a)]));assert.equal(next.records[0].state,'current');
});
test('rejects invalid cursor, sequence, envelope identity and revision collision',()=>{
 const input=args([a],1,[row(2,b)]);
 assert.throws(()=>stagePage({...input,page:{...input.page,cursor:9}}));
 assert.throws(()=>stagePage({...input,page:{...input.page,updates:[{...input.page.updates[0],seq:1}]}}));
 assert.throws(()=>stagePage({...input,decoded:[{...input.decoded[0],envelopeId:'bad'}]}));
 assert.throws(()=>stagePage(args([a],1,[row(2,{...a,value:{text:'collision'}})])),/collision/);
});
test('empty final page valid, empty continuing page rejected',()=>{
 assert.equal(stagePage(args([a],1,[])).cursor,1);
 assert.throws(()=>stagePage(args([a],1,[],true)));
});
