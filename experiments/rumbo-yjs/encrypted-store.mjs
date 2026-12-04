import {stagePage} from './sync-revisions.mjs';
// Synthetic-only encrypted snapshot store. Crypto outside IndexedDB transaction;
// compare-and-swap on the exact encrypted snapshot prevents stale commits.
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const aad=enc.encode('rumbo:synthetic:local-store:v1');
const max=8*1024*1024;
function checkKey(key){if(key?.type!=='secret'||key.algorithm?.name!=='AES-GCM'||key.algorithm.length!==256||key.extractable)throw Error('Nonextractable AES-256-GCM key required');}
export function openEncryptedStore(indexedDB,name='rumbo-encrypted-synthetic-v1'){
 if(typeof name!=='string'||!name.startsWith('rumbo-encrypted-synthetic-'))return Promise.reject(Error('Only isolated synthetic stores allowed'));
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(name,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('state');
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
 });
}
export function readCiphertext(db){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readonly'),req=tx.objectStore('state').get('sync');
  tx.oncomplete=()=>resolve(req.result??null);
  tx.onabort=()=>reject(tx.error??Error('Read aborted'));
 });
}
async function decrypt(raw,key,crypto){
 checkKey(key);
 if(raw===null)return {cursor:0,revisions:[]};
 if(raw.version!==1||!(raw.iv instanceof Uint8Array)||raw.iv.length!==12||!(raw.cipher instanceof Uint8Array)||raw.cipher.length<16||raw.cipher.length>max+16)throw Error('Invalid encrypted store');
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.iv,additionalData:aad},key,raw.cipher);
 const state=JSON.parse(dec.decode(plain));
 if(!Number.isSafeInteger(state.cursor)||state.cursor<0||!Array.isArray(state.revisions))throw Error('Invalid state');
 return state;
}
export async function readEncryptedStore(db,key,crypto=globalThis.crypto){return decrypt(await readCiphertext(db),key,crypto);}
const equalBytes=(a,b)=>a instanceof Uint8Array&&b instanceof Uint8Array&&a.length===b.length&&a.every((x,i)=>x===b[i]);
const same=(a,b)=>a===null||b===null?a===b:a.version===b.version&&equalBytes(a.iv,b.iv)&&equalBytes(a.cipher,b.cipher);
export async function commitEncryptedPage(db,{expectedCursor,page,decoded,key,crypto=globalThis.crypto}){
 const previous=await readCiphertext(db),state=await decrypt(previous,key,crypto);
 if(state.cursor!==expectedCursor)throw Error('Cursor changed');
 const result=stagePage({stored:state.revisions,cursor:state.cursor,page,decoded});
 const plain=enc.encode(JSON.stringify({cursor:result.cursor,revisions:result.revisions}));
 if(plain.length>max)throw Error('Encrypted store byte limit');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,plain));
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),req=store.get('sync');
  let reason;
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(reason??tx.error??Error('Commit aborted'));
  req.onsuccess=()=>{
   if(!same(req.result??null,previous)){reason=Error('Encrypted state changed; retry');tx.abort();return;}
   store.put({version:1,iv,cipher},'sync');
  };
 });
}
