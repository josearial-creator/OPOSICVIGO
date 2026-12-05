import {inspectTestPage} from './private-transfer.mjs';
// Synthetic-only cache: persist original ciphertext, never decrypted records.
export function openReceivedArchive(indexedDB,vaultId,deviceId,fingerprint){
 if(!/^[a-f0-9]{32}$/.test(vaultId)||!/^[a-f0-9]{64}$/.test(deviceId)||!/^[a-f0-9]{16}$/.test(fingerprint))throw Error('Invalid archive scope');
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('rumbo-received-synthetic-v1-'+vaultId+'-'+deviceId+'-'+fingerprint,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('rows',{keyPath:'seq'});
  req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Archive blocked'));
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
 });
}
export async function archivePage(db,page,after,key,crypto=globalThis.crypto){
 const result=await inspectTestPage({page,after,key,crypto});
 if(page.cursor>1000)throw Error('Archive limit exceeded');
 // Atomic add of immutable rows. Repeated pages must match existing ciphertext.
 await new Promise((resolve,reject)=>{
  const tx=db.transaction('rows','readwrite'),store=tx.objectStore('rows');
  let reason;
  tx.oncomplete=resolve;tx.onabort=()=>reject(reason??tx.error??Error('Archive write aborted'));
  for(const row of page.updates){
   const req=store.get(row.seq);
   req.onsuccess=()=>{
    if(req.result){
     if(req.result.id!==row.id||req.result.envelope!==row.envelope){reason=Error('Archive sequence conflict');tx.abort();}
    }else store.add({seq:row.seq,id:row.id,envelope:row.envelope});
   };
  }
 });
 return result;
}
export async function restoreArchive(db,key,crypto=globalThis.crypto){
 const rows=await new Promise((resolve,reject)=>{
  const tx=db.transaction('rows','readonly'),req=tx.objectStore('rows').getAll();
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error??Error('Archive read aborted'));
 });
 if(rows.length>1000)throw Error('Archive limit exceeded');
 let cursor=0;const records=[],incompatible=[];
 for(let i=0;i<rows.length;i+=20){
  const updates=rows.slice(i,i+20),end=cursor+updates.length;
  const result=await inspectTestPage({page:{updates,cursor:end,more:end<rows.length},after:cursor,key,crypto});
  records.push(...result.records);incompatible.push(...result.incompatible);cursor=end;
 }
 return {cursor,records,incompatible};
}
