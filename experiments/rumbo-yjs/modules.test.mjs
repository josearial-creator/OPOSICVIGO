import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {modules} from './modules.mjs';
function device(){const doc=new Y.Doc();return {doc,bridge:modules({doc,async save(fn){doc.transact(fn);},async close(){doc.destroy();}})};}
test('shared application bridge exposes all eleven modules and remote updates',async()=>{const a=device(),b=device();try{assert.equal(Object.keys(a.bridge.adapters).length,11);let calls=0;const stop=b.bridge.subscribe(s=>{calls++;assert.equal(s.version,1);});await a.bridge.adapters.tasks.add({id:'synthetic',text:'Ficticia',done:false});Y.applyUpdate(b.doc,Y.encodeStateAsUpdate(a.doc),'remote');assert.equal(b.bridge.snapshot().tasks[0].text,'Ficticia');assert.ok(calls>0);const snapshot=b.bridge.snapshot();snapshot.tasks[0].text='Modified copy';assert.equal(b.bridge.snapshot().tasks[0].text,'Ficticia');stop();const count=calls;await b.bridge.adapters.tasks.edit('synthetic',{done:true});assert.equal(calls,count);}finally{await a.bridge.close();await b.bridge.close();}});
test('UI subscriber failure does not interrupt record persistence',async()=>{const a=device();try{a.bridge.subscribe(()=>{throw Error('Synthetic UI failure');});await a.bridge.adapters.tasks.add({id:'a',text:'Ficticia',done:false});assert.equal(a.bridge.snapshot().tasks.length,1);}finally{await a.bridge.close();}});
