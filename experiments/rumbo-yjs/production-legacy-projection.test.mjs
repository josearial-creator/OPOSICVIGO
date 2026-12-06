import test from 'node:test';
import assert from 'node:assert/strict';
import {projectLegacyRecords,reconstructLegacyRecords} from './production-legacy-projection.mjs';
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
 assert.ok(p.absent.includes(key));assert.equal(p.absent.length,7);
});
test('duplicate identifiers reject; oversized data is preserved and flagged',async()=>{
 await assert.rejects(projectLegacyRecords(store({[key]:{version:1,items:[{id:'a'},{id:'a'}],sessions:[]}})),/duplicate/);
 const p=await projectLegacyRecords(store({[key]:{version:1,items:[{id:'a',text:'x'.repeat(65000)}],sessions:[]}}));
 assert.equal(p.records[0].withinConservativeLimit,false);
 assert.equal(p.records[0].value.record.text.length,65000);
});
test('absence is not deletion and source changes block projection',async()=>{
 const p=await projectLegacyRecords(store({}));assert.deepEqual(p.records,[]);assert.equal(p.absent.length,8);
 let reads=0;
 await assert.rejects(projectLegacyRecords({getItem:k=>k===key?JSON.stringify({version:1,items:[{id:'a',n:++reads}],sessions:[]}):null}),/source changed/);
});

test('evolution and diary preserve fields and distinct collection identities',async()=>{
 const record={id:'a',payload:{nested:['fictional']}};
 const p=await projectLegacyRecords(store({'rumbo-evolucion-v1':{version:1,real:[record],sessions:[],goals:[{id:'a',done:false}],draft:{text:'draft'}},'rumbo-historial-importado-v1':{version:1,entries:[record]}}));
 assert.equal(p.records.length,3);assert.equal(new Set(p.records.map(r=>r.recordId)).size,3);
 assert.deepEqual(p.records[0].value.record,record);assert.ok(p.unmapped.some(r=>r.field==='draft'));
});
test('daily maps, study observations, notes and favorites preserve values',async()=>{
 const values={'rumbo-rutinas-hoy-v1':{version:1,days:{'2026-01-01':{routines:[],pauses:[]}}},'rumbo-mi-camino-v1':{version:1,days:{'2026-01-01':{plan:['fictional'],counts:{}}}},'rumbo-preparacion-v1':{units:[{unit:'a',level:1,extra:true}],totals:{0:20}},'rumbo-replica-v1':{notes:{a:'note'},favorites:['a'],records:[{id:'untouched'}]}};
 const p=await projectLegacyRecords(store(values));
 assert.equal(p.records.length,6);assert.equal(new Set(p.records.map(r=>r.recordId)).size,6);
 assert.equal(p.records.find(r=>r.value.collection==='notes').value.record,'note');
 assert.equal(p.records.find(r=>r.value.collection==='totals').value.record,20);
 assert.ok(p.unmapped.some(r=>r.field==='records'));
});
test('duplicate imported variants and observations block rather than discard data',async()=>{
 await assert.rejects(projectLegacyRecords(store({'rumbo-historial-importado-v1':{version:1,entries:[{id:'a',x:1},{id:'a',x:2}]}})),/duplicate/);
 await assert.rejects(projectLegacyRecords(store({'rumbo-preparacion-v1':{units:[{unit:'a'},{unit:'a'}],totals:{}}})),/duplicate/);
});

test('complete assistant reconstruction preserves metadata and collection order',async()=>{
 const original={version:1,items:[{id:'z',text:'fictional',done:false,extra:{b:2,a:1}},{id:'a',text:'second',done:true}],priorityIds:['a','z'],sessions:[{id:'s2'},{id:'s1'}],timer:null,energy:'media',event:{title:'sample',at:''},extension:{enabled:true}};
 const projection=await projectLegacyRecords(store({[key]:original}));
 const restored=reconstructLegacyRecords(projection)[key];
 assert.deepEqual(restored,original);
 assert.deepEqual(Object.keys(restored),Object.keys(original));
 assert.deepEqual(restored.items.map(x=>x.id),['z','a']);
 assert.throws(()=>reconstructLegacyRecords({...projection,records:projection.records.slice(1)}),/Missing/);
});
