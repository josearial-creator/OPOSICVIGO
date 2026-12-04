import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {productivityAdapter} from './productivity.mjs';
function device(){const doc=new Y.Doc();return {doc,p:productivityAdapter({doc,async save(fn){doc.transact(fn);}})};}
function exchange(a,b){const x=Y.encodeStateAsUpdate(a.doc),y=Y.encodeStateAsUpdate(b.doc);Y.applyUpdate(a.doc,y);Y.applyUpdate(b.doc,x);}
const session={id:'a',title:'Sesión ficticia',area:'Estudio y oposiciones',date:'2026-12-03',seconds:900,source:'temporizador',projectId:'p1'};
test('independent sessions converge with exact duration and project links',async()=>{const a=device(),b=device();try{await a.p.importInitial([session]);exchange(a,b);await b.p.add({...session,id:'b',seconds:600});exchange(a,b);assert.deepEqual(a.p.read(),b.p.read());assert.equal(a.p.read().sessions.reduce((n,x)=>n+x.seconds,0),1500);assert.equal(b.p.read().sessions[0].projectId,'p1');}finally{a.doc.destroy();b.doc.destroy();}});
test('conflicting durations preserved and excluded from totals',async()=>{const a=device(),b=device();try{await a.p.add(session);await b.p.add({...session,seconds:600});exchange(a,b);assert.equal(a.p.read().conflicts[0].variants.length,2);assert.equal(a.p.read().sessions.length,0);}finally{a.doc.destroy();b.doc.destroy();}});
test('invalid migration does not write partial sessions',async()=>{const a=device();try{await assert.rejects(a.p.importInitial([session,{...session,id:'b',seconds:-1}]));assert.equal(a.p.read().sessions.length,0);}finally{a.doc.destroy();}});
