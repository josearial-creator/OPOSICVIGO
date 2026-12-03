import * as Y from 'yjs';
// Experimental transport. The encryption key is separate from authentication.
export function createClient({doc,key,token,endpoint,fetcher=fetch}){
 let busy=null;
 const headers={Authorization:'Bearer '+token};
 const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 async function request(url,options={}){const r=await fetcher(url,{...options,headers:{...headers,...options.headers},cache:'no-store'});if(!r.ok)throw Error('Relay HTTP '+r.status);return r.json();}
 // Full state on initial/restarted sessions avoids relying on volatile update queues.
 // An unchanged state is not sent again within the same session.
 let cursor=0,lastSent=null,pending=null;
 async function exchange(){
  const state=Y.encodeStateAsUpdate(doc),hash=await digest(state);
  if(hash!==lastSent){
   if(!pending||pending.hash!==hash){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,state));
    const bytes=new Uint8Array(12+cipher.length);bytes.set(iv);bytes.set(cipher,12);
    if(bytes.length>262144)throw Error('Experimental snapshot exceeds relay limit');
    pending={hash,bytes,id:await digest(bytes)};
   }
   const ack=await request(endpoint,{method:'POST',body:pending.bytes,headers:{'Content-Type':'application/octet-stream'}});
   if(ack.id!==pending.id||!Number.isSafeInteger(ack.seq)||ack.seq<1)throw Error('Invalid acknowledgement');
   lastSent=pending.hash;pending=null;
  }
  for(let page=0;page<1000;page++){
   const result=await request(endpoint+'?after='+cursor);
   if(!Array.isArray(result.updates)||typeof result.more!=='boolean')throw Error('Invalid page');
   let next=cursor;
   for(const update of result.updates){
    if(!Number.isSafeInteger(update.seq)||update.seq<=next)throw Error('Invalid sequence');
    const bytes=Uint8Array.from(atob(update.envelope),x=>x.charCodeAt(0));
    if(bytes.length<28||bytes.length>262144||await digest(bytes)!==update.id)throw Error('Invalid envelope');
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
    Y.applyUpdate(doc,new Uint8Array(plain),'remote');next=update.seq;
   }
   if(result.cursor!==next||(result.more&&next===cursor))throw Error('Invalid cursor');
   cursor=next;if(!result.more)return {cursor};
  }
  throw Error('Pagination limit');
 }
 return {sync(){if(!busy)busy=exchange().finally(()=>{busy=null;});return busy;}};
}
