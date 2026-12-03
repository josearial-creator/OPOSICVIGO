import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectsAdapter} from './projects.mjs';
function device(){const doc=new Y.Doc();return {doc,projects:projectsAdapter({doc,async save(fn){doc.transact(fn);}})};}
function exchange(a,b){const x=Y.encodeStateAsUpdate(a.doc),y=Y.encodeStateAsUpdate(b.doc);Y.applyUpdate(a.doc,y);Y.applyUpdate(b.doc,x);}
const p={id:'p1',name:'Proyecto ficticio',area:'Proyectos personales',next:'Siguiente paso',status:'Activo',priority:'Alta',due:'2026-12-10',createdAt:'2026-12-03T00:00:00Z',history:[]};
test('project migration preserves fields and independent history updates',async()=>{const a=device(),b=device();try{await a.projects.importInitial([p]);exchange(a,b);assert.deepEqual(b.projects.list(),[p]);await a.projects.edit(p.id,{status:'Terminado'});await b.projects.edit(p.id,{priority:'Baja'});await a.projects.appendHistory(p.id,{id:'h1',text:'Avance A',at:'2026-12-03T01:00:00Z'});await b.projects.appendHistory(p.id,{id:'h2',text:'Avance B',at:'2026-12-03T02:00:00Z'});exchange(a,b);assert.deepEqual(a.projects.list(),b.projects.list());assert.equal(a.projects.list()[0].status,'Terminado');assert.equal(a.projects.list()[0].priority,'Baja');assert.equal(a.projects.list()[0].history.length,2);}finally{a.doc.destroy();b.doc.destroy();}});
test('project deletion survives concurrent edit and prevents reimport',async()=>{const a=device(),b=device();try{await a.projects.add(p);exchange(a,b);await a.projects.remove(p.id);await b.projects.edit(p.id,{next:'Cambio offline'});exchange(a,b);assert.deepEqual(a.projects.list(),[]);assert.deepEqual(b.projects.list(),[]);await assert.rejects(a.projects.add(p));}finally{a.doc.destroy();b.doc.destroy();}});
test('invalid project migration makes no partial changes',async()=>{const a=device();try{await assert.rejects(a.projects.importInitial([p,{...p,id:'bad',due:'2026-02-31'}]));assert.deepEqual(a.projects.list(),[]);}finally{a.doc.destroy();}});
