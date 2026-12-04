import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {tasksAdapter} from './tasks.mjs';
function device(){const doc=new Y.Doc();return {doc,tasks:tasksAdapter({doc,async save(fn){doc.transact(fn);}})};}
function exchange(a,b){const x=Y.encodeStateAsUpdate(a.doc),y=Y.encodeStateAsUpdate(b.doc);Y.applyUpdate(a.doc,y);Y.applyUpdate(b.doc,x);}
const task={id:'synthetic-a',text:'Tarea ficticia',done:false,nextStep:'Siguiente paso',createdAt:'2026-12-03T00:00:00Z'};
test('migration and independent edits preserve task fields',async()=>{
 const a=device(),b=device();try{await a.tasks.importInitial([task]);exchange(a,b);await a.tasks.edit(task.id,{done:true});await b.tasks.edit(task.id,{nextStep:'Nuevo paso'});exchange(a,b);assert.equal(a.tasks.list()[0].done,true);assert.equal(a.tasks.list()[0].nextStep,'Nuevo paso');assert.deepEqual(a.tasks.list(),b.tasks.list());await assert.rejects(a.tasks.importInitial([task]));}finally{a.doc.destroy();b.doc.destroy();}
});
test('deletion wins over ordinary concurrent edits and cannot be reimported',async()=>{
 const a=device(),b=device();try{await a.tasks.add(task);exchange(a,b);await a.tasks.remove(task.id);await b.tasks.edit(task.id,{text:'Edición sin conexión'});exchange(a,b);assert.deepEqual(a.tasks.list(),[]);assert.deepEqual(b.tasks.list(),[]);await assert.rejects(a.tasks.add(task));await assert.rejects(b.tasks.importInitial([task]));}finally{a.doc.destroy();b.doc.destroy();}
});
test('invalid migration does not partially insert records',async()=>{
 const a=device();try{await assert.rejects(a.tasks.importInitial([task,{id:'invalid',text:'',done:false}]));assert.deepEqual(a.tasks.list(),[]);}finally{a.doc.destroy();}
});
