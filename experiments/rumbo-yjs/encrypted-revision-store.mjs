import {stagePage} from './sync-revisions.mjs';
// Encrypted revision snapshots with optimistic concurrency. No production UI or network binding.
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
export async function openEncryptedRevisionStore({indexedDB,key,name,crypto=globalThis.crypto,mode='synthetic'}){
 if(typeof name!=='string'||!(mode==='synthetic'?/^rumbo-encrypted-revisions-v1-[a-f0-9]{32}-[a-f0-9]{64}$/.test(name):mode==='production'&&/^rumbo-encrypted-revisions-production-v1-[a-f0-9]{32}-[a-f0-9]{64}$/.test(name)))throw Error('Invalid isolated store name');
 if(key?.type!=='secret'||key.extractable!==false||key.algorithm?.name!=='AES-GCM'||key.algorithm.length!==256||!key.usages.includes('encrypt')||!key.usages.includes('decrypt'))throw Error('Invalid encryption key');
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open(name,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('encrypted');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Store blocked'));
 });
 db.onversionchange=()=>db.close();
 function raw(){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('encrypted','readonly'),req=tx.objectStore('encrypted').get('current');
   tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error??Error('Read aborted'));
  });
 }
 async function decode(row){
  if(row===undefined)return {cursor:0,revisions:[]};
  if(row.version!==1||typeof row.generation!=='string')throw Error('Invalid encrypted snapshot');
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:enc.encode(name+':'+row.generation)},key,row.cipher);
  const state=JSON.parse(dec.decode(bytes));
  if(!Number.isSafeInteger(state.cursor)||state.cursor<0||!Array.isArray(state.revisions))throw Error('Invalid decrypted snapshot');
  return state;
 }
 async function commit(input){
  const before=await raw(),state=await decode(before);
  if(state.cursor!==input.expectedCursor)throw Error('Cursor changed');
  const staged=stagePage({stored:state.revisions,cursor:state.cursor,page:input.page,decoded:input.decoded});
  const generation=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(name+':'+generation)},key,enc.encode(JSON.stringify({cursor:staged.cursor,revisions:staged.revisions})));
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('encrypted','readwrite'),store=tx.objectStore('encrypted'),req=store.get('current');
   let reason;
   tx.oncomplete=resolve;tx.onabort=()=>reject(reason??tx.error??Error('Commit aborted'));
   req.onsuccess=()=>{
    if(req.result?.generation!==before?.generation){reason=Error('Concurrent snapshot change');tx.abort();return;}
    store.put({version:1,generation,iv,cipher},'current');
   };
  });
  return staged;
 }
 try{await decode(await raw());}catch(e){db.close();throw e;}
 return {read:async()=>decode(await raw()),commit,close:()=>db.close()};
}
