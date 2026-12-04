import {stagePage} from './sync-revisions.mjs';
// Isolated experimental database. Synthetic records only until encryption and migration are validated.
export function openRevisionStore(indexedDB,name='rumbo-revisions-synthetic-v1'){
 if(typeof name!=='string'||!name.startsWith('rumbo-revisions-synthetic-'))return Promise.reject(Error('Only isolated synthetic stores allowed'));
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(name,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('state');
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
 });
}
const empty=()=>({cursor:0,revisions:[]});
export function readRevisionStore(db){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readonly'),req=tx.objectStore('state').get('sync');
  tx.oncomplete=()=>resolve(req.result??empty());
  tx.onabort=()=>reject(tx.error??Error('Read aborted'));
 });
}
export function commitPage(db,{expectedCursor,page,decoded}){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');
  let result,reason;
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(reason??tx.error??Error('Commit aborted'));
  const req=store.get('sync');
  req.onsuccess=()=>{
   try{
    const previous=req.result??empty();
    if(previous.cursor!==expectedCursor)throw Error('Cursor changed; reload before retry');
    result=stagePage({stored:previous.revisions,cursor:previous.cursor,page,decoded});
    store.put({cursor:result.cursor,revisions:result.revisions},'sync');
   }catch(error){reason=error;tx.abort();}
  };
 });
}
