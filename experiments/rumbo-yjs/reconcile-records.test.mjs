import test from 'node:test';
import assert from 'node:assert/strict';
import {compareRecords,diagnoseModule} from './reconcile-records.mjs';
test('counts distinct additions and conflicts without changing originals',()=>{
 const a=[{id:'a',text:'same'},{id:'b',text:'local'},{id:'c',text:'edited'}];
 const b=[{text:'same',id:'a'},{id:'d',text:'remote'},{id:'c',text:'older'}];
 const before=JSON.stringify([a,b]);
 assert.deepEqual(compareRecords(a,b),{equal:1,localOnly:1,remoteOnly:1,conflict:1});
 assert.equal(JSON.stringify([a,b]),before);
});
test('rejects duplicate or missing identifiers',()=>{
 assert.throws(()=>compareRecords([{id:'a'},{id:'a'}],[]));
 assert.throws(()=>compareRecords([],[{}]));
});
test('compares dated reviews and weekly plans by logical identifier',()=>{
 const a={version:1,projects:[],reviews:[{date:'2026-12-04',achieved:'a'}],plans:[{week:'2026-11-30',focus:'a'}],parks:[]};
 const b={...a,reviews:[{date:'2026-12-04',achieved:'b'}],plans:[]};
 const report=diagnoseModule('rumbo-organizacion-v1',a,b);
 assert.equal(report.collections.find(x=>x.field==='reviews').conflict,1);
 assert.equal(report.collections.find(x=>x.field==='plans').localOnly,1);
 assert.equal(report.safeToApply,false);
});
test('missing module never interpreted as an intentional deletion',()=>{
 assert.equal(diagnoseModule('rumbo-asistente-v1',null,{version:1}).state,'module-absent');
});
test('assistant metadata differences are not silently ignored',()=>{
 const a={version:1,items:[],sessions:[],priorityIds:[],energy:'media'};
 const b={...a,energy:'alta'};
 assert.equal(diagnoseModule('rumbo-asistente-v1',a,b).otherFieldsDiffer,true);
});
