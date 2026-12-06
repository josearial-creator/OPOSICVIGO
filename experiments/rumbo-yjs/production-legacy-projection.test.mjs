import test from 'node:test';
import assert from 'node:assert/strict';
import {projectLegacyRecords} from './production-legacy-projection.mjs';
const store=values=>({getItem:k=>Object.hasOwn(values,k)?JSON.stringify(values[k]):null});
const key='rumbo-asistente-v1',org='rumbo-organizacion-v1';
test('stable identifiers across edits and distinct collections; preserve all record fields',async()=>{
 const task={id:'a',text:'fictional',done:false,extra:{x:1}};
 const a=await projectLegacyRecords(store({[key]:{version:1,items:[task],sessions:[{id:'a',seconds:10}],priorityIds:['a']}}));
 const b=await projectLegacyRecords(store({[key]:{version:1,items:[{...task,done:true}],sessions:[]}}));
 assert.equal(a.records[0].recordId,b.records[0].recordId);
 assert.notEqual(a.records[0].recordId,a.records[1].recordId);
 assert.deepEqual(a.records[0].value.record,task);
 assert.deepEqual(a.unmapped,[{source:key,field:'priorityIds'}]);
 assert.equal(a.readyForCutover,false);
});
test('all four organization collections preserve their own identifiers',async()=>{
 const p=await projectLegacyRecords(store({[org]:{version:1,projects:[{id:'a'}],reviews:[{date:'a'}],plans:[{week:'a'}],parks:[{id:'a'}]}}));
 assert.equal(new Set(p.records.map(r=>r.recordId)).size,4);
 assert.deepEqual(p.absent,[key]);
});
test('duplicate identifiers reject; oversized data is preserved and flagged',async()=>{
 await assert.rejects(projectLegacyRecords(store({[key]:{version:1,items:[{id:'a'},{id:'a'}],sessions:[]}})),/duplicate/);
 const p=await projectLegacyRecords(store({[key]:{version:1,items:[{id:'a',text:'x'.repeat(65000)}],sessions:[]}}));
 assert.equal(p.records[0].withinConservativeLimit,false);
 assert.equal(p.records[0].value.record.text.length,65000);
});
test('absence is not deletion and source changes block projection',async()=>{
 const p=await projectLegacyRecords(store({}));assert.deepEqual(p.records,[]);assert.equal(p.absent.length,2);
 let reads=0;
 await assert.rejects(projectLegacyRecords({getItem:k=>k===key?JSON.stringify({version:1,items:[{id:'a',n:++reads}],sessions:[]}):null}),/source changed/);
});
