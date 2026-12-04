import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {evolutionAdapter} from './evolution.mjs';
function device(){const doc=new Y.Doc();return {doc,ev:evolutionAdapter({doc,async save(fn){doc.transact(fn);}})};}
function exchange(a,b){const x=Y.encodeStateAsUpdate(a.doc),y=Y.encodeStateAsUpdate(b.doc);Y.applyUpdate(a.doc,y);Y.applyUpdate(b.doc,x);}
const entry={id:'a',date:'2026-12-03T22:00:00Z',context:'Ficticio',response:'Respuesta',felt:'Sentimiento',improve:'Reflexión'};
const data={version:1,real:[entry],sessions:[{id:'s',date:null,seconds:null,completed:true,exercises:[]}],goals:[{id:'g',text:'Objetivo ficticio',done:false}],draft:null};
test('migration preserves diary, sessions and goal progress',async()=>{const a=device(),b=device();try{await a.ev.importInitial(data);exchange(a,b);assert.deepEqual(b.ev.read().data,data);await b.ev.setGoalDone('g',true);await a.ev.add('real',{...entry,id:'b'});exchange(a,b);assert.equal(a.ev.read().data.goals[0].done,true);assert.equal(b.ev.read().data.real.length,2);}finally{a.doc.destroy();b.doc.destroy();}});
test('concurrent conflicting IDs retain both diary versions',async()=>{const a=device(),b=device();try{await a.ev.add('real',entry);await b.ev.add('real',{...entry,context:'Otro texto'});exchange(a,b);for(const d of [a,b]){const r=d.ev.read();assert.equal(r.conflicts.length,1);assert.equal(r.conflicts[0].variants.length,2);assert.equal(r.data.real.length,0);}}finally{a.doc.destroy();b.doc.destroy();}});
test('identical concurrent records deduplicate',async()=>{const a=device(),b=device();try{await a.ev.add('real',entry);await b.ev.add('real',entry);exchange(a,b);assert.equal(a.ev.read().data.real.length,1);assert.equal(b.ev.read().conflicts.length,0);}finally{a.doc.destroy();b.doc.destroy();}});
test('unfinished drafts and invalid records cannot be silently discarded',async()=>{const a=device();try{await assert.rejects(a.ev.importInitial({...data,draft:{id:'draft'}}));await assert.rejects(a.ev.importInitial({...data,real:[entry,{...entry,id:'bad',date:'invalid'}]}));assert.equal(a.ev.read().data.real.length,0);}finally{a.doc.destroy();}});
