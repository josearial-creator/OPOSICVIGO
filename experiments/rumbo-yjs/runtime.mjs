import * as Y from 'yjs';
import {encryptedLocal} from './encrypted-local.mjs';
import {createClient} from './client.mjs';
import {automaticSync} from './automatic.mjs';
import {deriveEncryptionKey} from './keys.mjs';
// Experimental single-writer runtime. Web Locks protect each local database.
export async function openRuntime({name,passphrase,metadata,token,endpoint,localOnly=false,win=window,fetcher=fetch,onStatus=()=>{}}){
 const locks=win.navigator.locks;
 if(!locks)throw Error('Exclusive local storage requires Web Locks');
 let release, acquiredResolve, acquiredReject;
 const held=new Promise(r=>{release=r;});
 const acquired=new Promise((r,j)=>{acquiredResolve=r;acquiredReject=j;});
 const lockTask=locks.request('rumbo-yjs:'+name,{ifAvailable:true},async lock=>{
  if(!lock){acquiredReject(Error('Local database already open in another tab'));return;}
  acquiredResolve();await held;
 }).catch(acquiredReject);
 const doc=new Y.Doc();
 let store,automatic,active=null,closed=false;
 try{
  await acquired;
  const key=await deriveEncryptionKey(passphrase,metadata);
  store=await encryptedLocal({doc,key,name,indexedDB:win.indexedDB});
  const transport=localOnly?null:createClient({doc,key,token,endpoint,fetcher});
  const client={sync(){if(closed)return Promise.reject(Error('Runtime closed'));if(!active)active=(async()=>{await store.flush();const result=await transport.sync();await store.flush();return result;})().finally(()=>{active=null;});return active;}};
  if(!localOnly)automatic=automaticSync({doc,client,win,onStatus});
  return {doc,async save(change){if(closed)throw Error('Runtime closed');doc.transact(()=>change(doc));await store.flush();},async close(){if(closed)return;closed=true;automatic?.stop();try{if(active)await active.catch(()=>{});await store.close();}finally{doc.destroy();release();await lockTask;}}};
 }catch(e){automatic?.stop();try{if(store)await store.close();}finally{doc.destroy();release();await lockTask;}throw e;}
}
