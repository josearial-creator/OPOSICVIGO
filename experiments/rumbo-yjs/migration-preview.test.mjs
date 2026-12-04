import test from 'node:test';
import assert from 'node:assert/strict';
import {previewLegacy} from './migration-preview.mjs';
test('migration preview is read-only and flags unresolved legacy records',async()=>{
 const data={'rumbo-asistente-v1':JSON.stringify({items:[{id:'a',text:'FICTITIOUS PRIVATE CONTENT'}],sessions:[],priorityIds:['a'],timer:{active:true}}),'rumbo-historial-importado-v1':JSON.stringify({entries:[{id:'h'}]}),'rumbo-mi-camino-v1':'invalid'};
 const storage={getItem:k=>data[k]??null,setItem(){throw Error('Unexpected write');},removeItem(){throw Error('Unexpected removal');}};
 const before=JSON.stringify(data),result=await previewLegacy(storage);
 assert.equal(JSON.stringify(data),before);
 assert.equal(result.ready,false);
 assert.equal(result.rows.find(r=>r.key==='rumbo-asistente-v1').counts.items,1);
 assert.deepEqual(result.rows.find(r=>r.key==='rumbo-asistente-v1').pending,['priorityIds','timer']);
 assert.equal(result.rows.find(r=>r.key==='rumbo-mi-camino-v1').status,'invalid');
 assert.equal(result.rows.find(r=>r.key==='rumbo-historial-importado-v1').counts.entries,1);
 assert.ok(result.rows.find(r=>r.key==='rumbo-asistente-v1').hash.match(/^[a-f0-9]{64}$/));
 assert.ok(!JSON.stringify(result).includes('FICTITIOUS PRIVATE CONTENT'));
 assert.deepEqual(result,await previewLegacy(storage));
});
