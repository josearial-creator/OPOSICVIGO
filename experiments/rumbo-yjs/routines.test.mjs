import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {routinesAdapter} from './routines.mjs';
function device(){const doc=new Y.Doc();return {doc,r:routinesAdapter({doc,async save(fn){doc.transact(fn);}})};}
function exchange(a,b){const x=Y.encodeStateAsUpdate(a.doc),y=Y.encodeStateAsUpdate(b.doc);Y.applyUpdate(a.doc,y);Y.applyUpdate(b.doc,x);}
const day='2026-12-03',p={at:day+'T10:00:00Z',decision:'seguir'},q={at:day+'T11:00:00Z',decision:'cambiar'};
test('routine uncheck and independent pause records converge',async()=>{const a=device(),b=device();try{await a.r.importInitial({version:1,days:{[day]:{routines:['estudiar'],pauses:[p]}}});exchange(a,b);await a.r.set(day,'estudiar',false);await b.r.set(day,'revisar',true);await b.r.appendPause(day,q);exchange(a,b);assert.deepEqual(a.r.read(),b.r.read());assert.deepEqual(a.r.read().days[day],{routines:['revisar'],pauses:[p,q]});}finally{a.doc.destroy();b.doc.destroy();}});
test('identical pauses deduplicate without losing different decisions',async()=>{const a=device(),b=device();try{await a.r.appendPause(day,p);await b.r.appendPause(day,p);await b.r.appendPause(day,{...p,decision:'cambiar'});exchange(a,b);assert.equal(a.r.read().days[day].pauses.length,2);assert.deepEqual(a.r.read(),b.r.read());}finally{a.doc.destroy();b.doc.destroy();}});
test('invalid migration does not write partial days',async()=>{const a=device();try{await assert.rejects(a.r.importInitial({version:1,days:{[day]:{routines:[],pauses:[p]},'2026-02-31':{routines:[],pauses:[]}}}));assert.deepEqual(a.r.read().days,{});}finally{a.doc.destroy();}});
