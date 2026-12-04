import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {importRuntime} from './import-runtime.mjs';
import {modules} from './modules.mjs';
test('designated source imports existing diary and tasks into the runtime exactly once',async()=>{
 const doc=new Y.Doc();
 const runtime={doc,async save(fn){doc.transact(()=>fn(doc));},async close(){doc.destroy();}};
 const storage={getItem:k=>({
 'rumbo-asistente-v1':JSON.stringify({items:[{id:'t1',text:'Synthetic task',done:false}],sessions:[]}),
 'rumbo-evolucion-v1':JSON.stringify({version:1,draft:null,real:[{id:'d1',date:'2026-01-01',context:'Synthetic diary',response:'',felt:'',improve:''}],sessions:[],goals:[]})
 })[k]??null};
 try{
 await assert.rejects(importRuntime(runtime,storage),/authority/);
 const report=await importRuntime(runtime,storage,{initialAuthority:true});
 const bridge=modules(runtime);assert.equal(bridge.snapshot().tasks[0].text,'Synthetic task');assert.equal(bridge.snapshot().evolution.data.real[0].context,'Synthetic diary');
 assert.equal(report.readyForCutover,false);
 await assert.rejects(importRuntime(runtime,storage,{initialAuthority:true}),/empty/);
 await bridge.adapters.tasks.edit('t1',{done:true});assert.equal(bridge.snapshot().tasks[0].done,true);
 await bridge.close();
 }finally{doc.destroy();}
});
