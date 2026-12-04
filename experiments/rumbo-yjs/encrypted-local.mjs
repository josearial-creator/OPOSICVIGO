import * as Y from 'yjs';
// Encrypted local snapshots, with ordered writes and explicit durability acknowledgement.
// The caller supplies an unlocked key; no credentials or plaintext are stored in IndexedDB.
export async function encryptedLocal({doc,key,name,indexedDB=globalThis.indexedDB}){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('snapshots');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 function read(){return new Promise((resolve,reject)=>{const t=db.transaction('snapshots','readonly'),r=t.objectStore('snapshots').get('current');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 function write(value){return new Promise((resolve,reject)=>{const t=db.transaction('snapshots','readwrite');t.objectStore('snapshots').put(value,'current');t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Local write aborted'));});}
 try{
  const saved=await read();
  if(saved){if(saved.version!==1)throw Error('Unsupported local format');const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv},key,saved.cipher);Y.applyUpdate(doc,new Uint8Array(plain),'local-restore');}
 }catch(e){db.close();throw e;}
 let queue=Promise.resolve(),failure=null,closed=false;
 const update=()=>{const state=Y.encodeStateAsUpdate(doc);queue=queue.catch(()=>{}).then(async()=>{const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,state);await write({version:1,iv,cipher});failure=null;}).catch(e=>{failure=e;});};
 doc.on('update',update);
 async function flush(){if(closed)throw Error('Local store closed');await queue;if(failure)throw failure;}
 return {flush,async close(){doc.off('update',update);try{await flush();}finally{closed=true;db.close();}}};
}
