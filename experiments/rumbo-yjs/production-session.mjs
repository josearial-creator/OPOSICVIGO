import {createPrivateClient} from './private-client.mjs';
import {createBrowserKeyStore} from './browser-key-store.mjs';
import {openOutbox,enqueue,pending,confirmed} from './revision-outbox.mjs';
import {openEncryptedRevisionStore} from './encrypted-revision-store.mjs';
import {createEncryptedPrivateTransport} from './encrypted-private-transport.mjs';
import {createPrivateCoordinator} from './private-coordinator.mjs';
import {sealRevision,openRevision} from './revision-envelope.mjs';

// Explicit opt-in; no automatic enrollment, legacy writes, or network activity on open.
export async function openProductionSession({indexedDB,identity,vaultId,baseUrl,fetcher,crypto=globalThis.crypto,online,clock=()=>Date.now(),notify,onError}){
 const deviceId=identity?.deviceId;
 if(!/^[a-f0-9]{64}$/.test(deviceId??'')||identity.privateKey?.extractable!==false)throw Error('Invalid production identity');
 const client=createPrivateClient({identity,vaultId,baseUrl,fetcher,crypto,clock,mode:'production'});
 const keys=createBrowserKeyStore(indexedDB,vaultId,deviceId,'production');
 const saved=await keys.load();
 if(!saved?.confirmed)throw Error('Confirmed production recovery key required');
 const suffix=vaultId+'-'+deviceId;
 const store=await openEncryptedRevisionStore({indexedDB,key:saved.key,name:'rumbo-encrypted-revisions-production-v1-'+suffix,crypto,mode:'production'});
 let outbox;
 try{outbox=await openOutbox(indexedDB,'rumbo-outbox-production-v1-'+suffix,'production');}
 catch(e){store.close();throw e;}
 const transport=createEncryptedPrivateTransport({client,store,key:saved.key,crypto,mode:'production'});
 const coordinator=createPrivateCoordinator({outbox,transport,store,online,clock,notify,onError});
 let closing=false,closed=false,closePromise;
 const writes=new Set();
 let queueChain=Promise.resolve();
 const assertOpen=()=>{if(closing||closed)throw Error('Production session closed');};
 return {
  queue(revision){
   assertOpen();
   const job=queueChain.catch(()=>{}).then(async()=>{
    if(revision.deviceId!==deviceId)throw Error('Unexpected revision device');
    const envelope=await sealRevision(revision,saved.key,crypto,'production');
    if(envelope.bytes.length>65536)throw Error('Revision exceeds relay limit; preserve original');
    // Compare canonical authenticated revisions, not randomized ciphertext.
    const target=(await openRevision(envelope.bytes,envelope.id,saved.key,crypto,'production')).revision;
    const same=r=>{if(r.recordId!==target.recordId||r.revisionId!==target.revisionId)return false;if(JSON.stringify(r)!==JSON.stringify(target))throw Error('Revision identifier collision');return true;};
    const local=await store.read();
    if(local.revisions.some(same))return target.revisionId;
    for(const entry of [...await pending(outbox),...await confirmed(outbox)]){
     const decoded=await openRevision(entry.bytes,entry.id,saved.key,crypto,'production');
     if(same(decoded.revision))return entry.id;
    }
    try{return await enqueue(outbox,envelope,crypto);}
    catch(error){
     // Backpressure: free a bounded batch only through authenticated receipts.
     // Offline/retry states must leave the original and the queue untouched.
     if(error?.message!=='Outbox full')throw error;
     const status=await coordinator.tick();
     if(!['synced','pending'].includes(status.state)||!status.sent)throw error;
     return enqueue(outbox,envelope,crypto);
    }
   });
   queueChain=job;
   writes.add(job);job.then(()=>writes.delete(job),()=>writes.delete(job));
   return job;
  },
  tick(){assertOpen();return coordinator.tick();},
  async read(){assertOpen();return store.read();},
  async readWithQueued(){
   assertOpen();await queueChain.catch(()=>{});
   const local=await store.read(),all=new Map(local.revisions.map(r=>[r.revisionId,r]));
   for(const entry of [...await pending(outbox),...await confirmed(outbox)]){
    const {revision}=await openRevision(entry.bytes,entry.id,saved.key,crypto,'production');
    const previous=all.get(revision.revisionId);
    if(previous&&JSON.stringify(previous)!==JSON.stringify(revision))throw Error('Revision identifier collision');
    all.set(revision.revisionId,revision);
   }
   return {cursor:local.cursor,revisions:[...all.values()]};
  },
  close(){
   if(closePromise)return closePromise;
   closing=true;coordinator.stop();
   closePromise=(async()=>{
    try{await Promise.allSettled([...writes]);await coordinator.tick();await client.disconnect();}
    finally{outbox.close();store.close();closed=true;}
   })();
   return closePromise;
  }
 };
}
