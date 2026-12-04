import test from 'node:test';
import assert from 'node:assert/strict';
import {createRevision,inspectRevisions} from './record-revisions.mjs';
import {resolveConflict} from './resolve-conflict.mjs';
const at='2026-12-04T17:00:00Z',recordId='task-1';
const make=(revisionId,parents=[],extra={})=>createRevision({recordId,revisionId,deviceId:'pc',parents,at,value:{text:revisionId},...extra});
const a=make('a'),b=make('b',['a']),c=make('c',['a'],{deviceId:'mobile'});
const base={recordId,revisions:[a,b,c],expectedHeads:['b','c'],revisionId:'d',deviceId:'pc',at};
test('explicit selection preserves original branches and joins heads',()=>{
 const before=JSON.stringify(base);
 const d=resolveConflict({...base,choice:{kind:'select',revisionId:'c'}});
 assert.deepEqual(d.value,c.value);assert.deepEqual(d.parents,['b','c']);
 assert.equal(inspectRevisions(recordId,[...base.revisions,d]).state,'current');
 assert.equal(JSON.stringify(base),before);
});
test('explicit merged value creates a new revision',()=>{
 const d=resolveConflict({...base,choice:{kind:'merge',value:{text:'combined'}}});
 assert.deepEqual(d.value,{text:'combined'});
});
test('new concurrent revision invalidates previous selection',()=>{
 const e=make('e',['b']);
 assert.throws(()=>resolveConflict({...base,revisions:[...base.revisions,e],choice:{kind:'select',revisionId:'c'}}),/changed/);
});
test('deletion requires explicit confirmation',()=>{
 const del=make('c',['a'],{deleted:true,value:undefined});
 const args={...base,revisions:[a,b,del]};
 assert.throws(()=>resolveConflict({...args,choice:{kind:'select',revisionId:'c'}}),/confirmation/);
 assert.equal(resolveConflict({...args,choice:{kind:'select',revisionId:'c',confirmDeletion:true}}).deleted,true);
 assert.throws(()=>resolveConflict({...base,choice:{kind:'delete'}}));
 assert.equal(resolveConflict({...base,choice:{kind:'delete',confirmDeletion:true}}).deleted,true);
});
test('rejects incomplete graphs, obsolete choices and duplicate new id',()=>{
 assert.throws(()=>resolveConflict({...base,revisions:[b,c],choice:{kind:'select',revisionId:'c'}}));
 assert.throws(()=>resolveConflict({...base,choice:{kind:'select',revisionId:'a'}}));
 assert.throws(()=>resolveConflict({...base,revisionId:'a',choice:{kind:'select',revisionId:'c'}}));
});
