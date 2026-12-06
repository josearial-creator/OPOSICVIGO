import {envelopeId} from './revision-envelope.mjs';
// Isolated synthetic outbox. Stores ciphertext, never plaintext or credentials.
export function openOutbox(indexedDB,name='rumbo-outbox-synthetic-v1',mode='synthetic'){
 if(typeof name!=='string'||!(mode==='synthetic'?name.startsWith('rumbo-outbox-synthetic-'):mode==='production'&&/^rumbo-outbox-production-v1-[a-f0-9]{32}-[a-f0-9]{64}$/.test(name)))return Promise.reject(Error('Invalid isolated outbox namespace'));
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(name,2);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('pending'))req.result.createObjectStore('pending',{keyPath:'id'});if(!req.result.objectStoreNames.contains('confirmed'))req.result.createObjectStore('confirmed',{keyPath:'id'});};
  req.onblocked=()=>reject(Error('Queue upgrade blocked; close other tabs'));
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
 });
}
export async function enqueue(db,envelope,crypto=globalThis.crypto){
 const bytes=new Uint8Array(envelope.bytes),id=await envelopeId(bytes,crypto);
 if(id!==envelope.id)throw Error('Invalid outgoing envelope');
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('pending','readwrite'),store=tx.objectStore('pending');
  let reason;
  tx.oncomplete=()=>resolve(id);
  tx.onabort=()=>reject(reason??tx.error??Error('Queue write aborted'));
  const existing=store.get(id);
  existing.onsuccess=()=>{
   if(existing.result)return;
   const count=store.count();
   count.onsuccess=()=>{
    if(count.result>=128){reason=Error('Outbox full');tx.abort();return;}
    store.add({id,bytes});
   };
  };
 });
}
export function pending(db){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('pending','readonly'),req=tx.objectStore('pending').getAll();
  tx.oncomplete=()=>resolve(req.result);
  tx.onabort=()=>reject(tx.error??Error('Queue read aborted'));
 });
}
export function confirmed(db){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('confirmed','readonly'),req=tx.objectStore('confirmed').getAll();
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error??Error('Receipt read aborted'));
 });
}
export function retireConfirmed(db,ids){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('confirmed','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??Error('Receipt retirement aborted'));
  for(const id of ids)tx.objectStore('confirmed').delete(id);
 });
}
function acknowledge(db,entry,ack,retain){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['pending','confirmed'],'readwrite');
  tx.oncomplete=()=>resolve();
  tx.onabort=()=>reject(tx.error??Error('Acknowledgement aborted'));
  if(retain)tx.objectStore('confirmed').put({...entry,seq:ack.seq});
  tx.objectStore('pending').delete(entry.id);
 });
}
// Multiple clients may send the same ciphertext; relay idempotency is required.
export async function flushOutbox(db,transport,{limit=20,retainConfirmed=false}={}){
 if(!Number.isInteger(limit)||limit<1||limit>128)throw Error('Invalid flush limit');
 const entries=(await pending(db)).slice(0,limit);
 let sent=0;
 for(const entry of entries){
  const ack=await transport.send(entry);
  if(ack?.id!==entry.id||!Number.isSafeInteger(ack.seq)||ack.seq<1)throw Error('Invalid acknowledgement');
  await acknowledge(db,entry,ack,retainConfirmed);sent++;
 }
 return {sent,remaining:(await pending(db)).length};
}
