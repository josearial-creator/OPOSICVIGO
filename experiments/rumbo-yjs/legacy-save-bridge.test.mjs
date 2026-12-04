import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {attachLegacySaveBridge} from './legacy-save-bridge.mjs';
import {legacyArchive} from './legacy-archive.mjs';
test('real save event names capture changes without touching the original stores',async()=>{
 const doc=new Y.Doc(),win=new EventTarget();
 win.setTimeout=setTimeout;win.clearTimeout=clearTimeout;
 const values=new Map(),storage={getItem:k=>values.get(k)??null};
 const runtime={doc,async save(fn){doc.transact(fn);}};
 const status=[],bridge=attachLegacySaveBridge({runtime,win,storage,onStatus:s=>status.push(s),delay:100});
 try{
 const key='rumbo-evolucion-v1',raw=JSON.stringify({real:[{id:'one',context:'Synthetic'}]});
 values.set(key,raw);win.dispatchEvent(new Event('rumbo:evolution-changed'));await bridge.flush();
 const archive=legacyArchive(runtime);const first=archive.inventory()[0];
 assert.equal(await archive.recover(key,first.digest),raw);assert.equal(values.get(key),raw);
 values.set('rumbo-asistente-v1','{"items":[]}');win.dispatchEvent(new Event('rumbo:assistant-changed'));await bridge.flush();
 assert.equal(archive.inventory().length,2);assert.equal(status.at(-1),'local-archive-verified');
 }finally{await bridge.close();doc.destroy();}
});
