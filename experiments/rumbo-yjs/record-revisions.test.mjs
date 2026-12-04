import test from 'node:test';
import assert from 'node:assert/strict';
import {createRevision,inspectRevisions} from './record-revisions.mjs';
const rev=(revisionId,parents=[],deviceId='pc',extra={})=>createRevision({recordId:'task-1',revisionId,parents,deviceId,at:'2026-12-04T17:00:00Z',value:{text:revisionId},...extra});
test('causal revision wins independently of timestamps',()=>{
 const a=rev('a'),b=rev('b',['a'],'mobile',{at:'2026-12-03T17:00:00Z'});
 const r=inspectRevisions('task-1',[b,a,a]);
 assert.equal(r.state,'current');assert.deepEqual(r.heads.map(x=>x.revisionId),['b']);
});
test('parallel edits retain both heads; explicit resolution joins them',()=>{
 const a=rev('a'),b=rev('b',['a']),c=rev('c',['a'],'mobile');
 assert.equal(inspectRevisions('task-1',[a,b,c]).state,'conflict');
 const d=rev('d',['b','c']);
 assert.equal(inspectRevisions('task-1',[d,c,a,b]).state,'current');
});
test('explicit deletion remains a revision and conflicts with parallel edit',()=>{
 const a=rev('a'),b=rev('b',['a'],'pc',{deleted:true,value:undefined}),c=rev('c',['a'],'mobile');
 assert.equal(inspectRevisions('task-1',[a,b]).state,'deleted');
 assert.equal(inspectRevisions('task-1',[a,b,c]).state,'conflict');
});
test('missing ancestors never treated as complete',()=>{
 const r=inspectRevisions('task-1',[rev('b',['a'])]);
 assert.equal(r.state,'incomplete');assert.deepEqual(r.missing,['a']);
});
test('rejects collisions, cycles, mixed records and malformed deletion',()=>{
 assert.throws(()=>inspectRevisions('task-1',[rev('a'),rev('a',[],'mobile')]),/collision/);
 assert.throws(()=>inspectRevisions('task-1',[rev('a',['b']),rev('b',['a'])]),/cycle/);
 assert.throws(()=>inspectRevisions('other',[rev('a')]),/Mixed/);
 assert.throws(()=>rev('a',[],'pc',{deleted:true}),/payload/);
});
test('empty graph is not a deletion',()=>assert.equal(inspectRevisions('task-1',[]).state,'empty'));
