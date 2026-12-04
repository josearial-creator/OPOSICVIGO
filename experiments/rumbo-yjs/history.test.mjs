import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {historyAdapter} from './history.mjs';
function device(){const doc=new Y.Doc();return {doc,history:historyAdapter({doc,async save(fn){doc.transact(fn);}})};}
const entry=i=>({id:'synthetic:'+i,kind:['reflection','situation','quick'][i%3],date:'2026-01-01',title:'Synthetic '+i,payload:{text:'Fictitious '+i,extra:{preserved:true}}});
test('198 imported records retain all fields and deduplicate repeated import',async()=>{
 const a=device();try{const entries=Array.from({length:198},(_,i)=>entry(i));await a.history.merge({version:1,entries});await a.history.merge({version:1,entries});const result=a.history.read();assert.equal(result.data.entries.length,198);assert.equal(result.totalVariants,198);assert.deepEqual(result.data.entries.find(e=>e.id===entries[0].id),entries[0]);assert.deepEqual(result.conflicts,[]);}finally{a.doc.destroy();}
});
test('concurrent differing imported records retain both originals',async()=>{
 const a=device(),b=device();try{await a.history.merge({version:1,entries:[entry(1)]});await b.history.merge({version:1,entries:[{...entry(1),title:'Different'}]});const update=Y.encodeStateAsUpdate(a.doc);Y.applyUpdate(a.doc,Y.encodeStateAsUpdate(b.doc));Y.applyUpdate(b.doc,update);for(const d of [a,b]){assert.equal(d.history.read().totalVariants,2);assert.equal(d.history.read().conflicts[0].variants.length,2);}}finally{a.doc.destroy();b.doc.destroy();}
});
