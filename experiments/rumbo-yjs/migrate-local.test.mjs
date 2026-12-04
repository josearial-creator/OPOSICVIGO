import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareMigration} from './migrate-local.mjs';
import {historyAdapter} from './history.mjs';
import {legacyArchive} from './legacy-archive.mjs';
test('isolated preparation preserves original history and does not authorize cutover',async()=>{
 const raw=JSON.stringify({version:1,entries:[{id:'sample',kind:'quick',date:'2026-01-01',title:'Synthetic',payload:{text:'Sample'}}]});
 const result=await prepareMigration({getItem:k=>k==='rumbo-historial-importado-v1'?raw:null});
 assert.equal(result.readyForCutover,false);assert.equal(result.report[0].status,'prepared');assert.ok(result.update);
 const doc=new Y.Doc();try{Y.applyUpdate(doc,result.update);assert.equal(historyAdapter({doc}).read().data.entries.length,1);const row=result.archived[0];assert.equal(await legacyArchive({doc}).recover(row.key,row.digest),raw);}finally{doc.destroy();}
});
test('incompatible source blocks publishing any prepared update',async()=>{
 const result=await prepareMigration({getItem:k=>k==='rumbo-asistente-v1'?JSON.stringify({items:[{id:'a',text:'Task',done:false}],sessions:[{id:'invalid'}]}):null});
 assert.equal(result.report[0].status,'blocked');assert.equal(result.update,null);assert.equal(result.readyForCutover,false);
});

test('archived-only records are not misreported as fully migrated',async()=>{
 const raw=JSON.stringify({favorites:['f1'],notes:{f1:'Synthetic'}});
 const result=await prepareMigration({getItem:k=>k==='rumbo-replica-v1'?raw:null});
 assert.equal(result.report[0].status,'archive-only');
 assert.deepEqual(result.archivedFields.map(x=>[x.field,x.count,x.status]),[['favorites',1,'archive-only'],['notes',1,'archive-only']]);
 assert.ok(result.remoteUnchecked.includes('Mi espacio remoto'));assert.equal(result.readyForCutover,false);
});

test('unfinished draft remains recoverable without blocking completed diary entries',async()=>{
 const raw=JSON.stringify({version:1,draft:{text:'Synthetic unfinished text'},real:[{id:'d1',date:'2026-01-01',context:'Synthetic entry',response:'',felt:'',improve:''}],sessions:[],goals:[]});
 const result=await prepareMigration({getItem:k=>k==='rumbo-evolucion-v1'?raw:null});
 assert.ok(result.update);assert.equal(result.report[0].status,'prepared');assert.ok(result.archivedFields.some(x=>x.field==='draft'));assert.equal(result.readyForCutover,false);
 const doc=new Y.Doc();try{Y.applyUpdate(doc,result.update);assert.equal(doc.getMap('evolution:real').size,1);const row=result.archived[0];assert.equal(await legacyArchive({doc}).recover(row.key,row.digest),raw);}finally{doc.destroy();}
});
