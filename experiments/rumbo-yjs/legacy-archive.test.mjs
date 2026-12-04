import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyArchive} from './legacy-archive.mjs';
function device(){const doc=new Y.Doc();return {doc,archive:legacyArchive({doc,async save(fn){doc.transact(fn);}})};}
test('archive preserves exact legacy bytes and excludes credential keys',async()=>{
 const a=device(),b=device();try{
 const original=' { "items": [], "extra": "synthetic" } ',data={'rumbo-asistente-v1':original,'rumbo-evolucion-v1':'malformed synthetic data','rumbo-secret':'not a record'};
 const storage={getItem:k=>data[k]??null,setItem(){throw Error('Unexpected write');}};
 const rows=await a.archive.capture(storage);assert.equal(rows.length,2);
 await a.archive.capture(storage);assert.equal(a.archive.inventory().length,2);
 Y.applyUpdate(b.doc,Y.encodeStateAsUpdate(a.doc));
 const row=rows.find(x=>x.key==='rumbo-asistente-v1');
 assert.equal(await b.archive.recover(row.key,row.digest),original);
 assert.ok(!JSON.stringify(b.archive.inventory()).includes('synthetic'));
 assert.equal(data['rumbo-asistente-v1'],original);
 data['rumbo-asistente-v1']='{"items":[{"id":"new"}]}';
 await a.archive.capture(storage);assert.equal(a.archive.inventory().length,3);
 assert.equal(await a.archive.recover(row.key,row.digest),original);
 }finally{a.doc.destroy();b.doc.destroy();}
});
test('archive rejects source changed during capture',async()=>{
 const a=device();try{let n=0;const storage={getItem:k=>k==='rumbo-asistente-v1'?String(++n):null};await assert.rejects(a.archive.capture(storage),/source changed/);assert.equal(a.archive.inventory().length,0);}finally{a.doc.destroy();}
});
