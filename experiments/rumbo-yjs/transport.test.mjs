import * as Y from 'yjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';

// Simulated append-only opaque relay, not a deployed Cloudflare service.
class Relay {
 records=new Map();
 async put(bytes){
  const id=Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex');
  this.records.set(id,new Uint8Array(bytes));return id;
 }
 list(){return [...this.records.values()].map(x=>new Uint8Array(x));}
}
async function device(relay,key){
 const doc=new Y.Doc(),pending=[];
 doc.on('update',(bytes,origin)=>{if(origin!=='remote')pending.push(new Uint8Array(bytes));});
 return {doc,pending,async sync(){
  while(pending.length){
   const iv=webcrypto.getRandomValues(new Uint8Array(12));
   const cipher=new Uint8Array(await webcrypto.subtle.encrypt({name:'AES-GCM',iv},key,pending[0]));
   const envelope=new Uint8Array(iv.length+cipher.length);envelope.set(iv);envelope.set(cipher,iv.length);
   await relay.put(envelope);pending.shift();
  }
  for(const envelope of relay.list()){
   const plain=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:envelope.slice(0,12)},key,envelope.slice(12));
   Y.applyUpdate(doc,new Uint8Array(plain),'remote');
  }
 }};
}
test('opaque relay connects devices and converges after offline edits',async()=>{
 const relay=new Relay(),key=await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const pc=await device(relay,key),mobile=await device(relay,key);
 try{
  pc.doc.getMap('tasks').set('a','Ficticia PC');await pc.sync();await mobile.sync();
  assert.equal(mobile.doc.getMap('tasks').get('a'),'Ficticia PC');
  mobile.doc.getMap('tasks').set('b','Ficticia movil');pc.doc.getMap('tasks').set('c','Ficticia independiente');
  await mobile.sync();await pc.sync();await mobile.sync();
  assert.deepEqual(pc.doc.getMap('tasks').toJSON(),mobile.doc.getMap('tasks').toJSON());
  assert.equal(relay.records.size,3);assert.equal(pc.pending.length+mobile.pending.length,0);
  await pc.sync();await mobile.sync();assert.equal(relay.records.size,3);
  assert.equal(Buffer.concat(relay.list()).includes(Buffer.from('Ficticia')),false);
 }finally{pc.doc.destroy();mobile.doc.destroy();}
});
