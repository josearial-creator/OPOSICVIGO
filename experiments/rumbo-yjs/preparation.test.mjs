import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {preparationAdapter} from './preparation.mjs';
import {prepareMigration} from './migrate-local.mjs';
function device(){const doc=new Y.Doc();return {doc,api:preparationAdapter({doc,async save(fn){doc.transact(fn);}})};}
function exchange(a,b){const x=Y.encodeStateAsUpdate(a.doc),y=Y.encodeStateAsUpdate(b.doc);Y.applyUpdate(a.doc,y);Y.applyUpdate(b.doc,x);}
const unit={unit:'Tema sintético',exams:[4],level:2,date:'2026-01-02',notes:''};
test('concurrent observations are preserved and identical imports deduplicated',async()=>{const a=device(),b=device();try{await a.api.record(unit);await b.api.record({...unit,level:3});exchange(a,b);await b.api.record(unit);exchange(a,b);assert.equal(a.api.read().units.length,2);assert.deepEqual(a.api.read(),b.api.read());}finally{a.doc.destroy();b.doc.destroy();}});
test('conflicting totals remain visible and require explicit resolution',async()=>{const a=device(),b=device();try{await a.api.setTotal(4,20);exchange(a,b);await a.api.setTotal(4,21);await b.api.setTotal(4,22);exchange(a,b);const result=a.api.read();assert.equal(result.totals[4],undefined);assert.deepEqual(result.conflicts[0].heads.map(x=>x.total).sort(),[21,22]);await assert.rejects(a.api.setTotal(4,23));await a.api.setTotal(4,23,result.conflicts[0].heads.map(x=>x.id));exchange(a,b);assert.equal(b.api.read().totals[4],23);assert.deepEqual(b.api.read().conflicts,[]);}finally{a.doc.destroy();b.doc.destroy();}});
test('migration imports preparation but does not authorize cutover',async()=>{const raw=JSON.stringify({units:[unit],totals:{4:20},updated:null});const m=await prepareMigration({getItem:k=>k==='rumbo-preparacion-v1'?raw:null});assert.ok(m.update);assert.equal(m.readyForCutover,false);const a=device();try{Y.applyUpdate(a.doc,m.update);assert.deepEqual(a.api.read().units,[unit]);assert.equal(a.api.read().totals[4],20);}finally{a.doc.destroy();}});

test('reference revision identifiers stay bounded over repeated edits',async()=>{const a=device();try{for(let i=1;i<=100;i++)await a.api.setTotal(4,i);assert.equal(a.api.read().totals[4],100);for(const row of a.doc.getMap('preparation:references').values()){assert.match(row.id,/^[a-f0-9]{64}$/);assert.ok(row.parents.every(x=>x.length===64));}}finally{a.doc.destroy();}});
