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
