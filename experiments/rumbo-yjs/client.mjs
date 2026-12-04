import * as Y from 'yjs';
// Each encrypted frame carries a bounded fragment of a complete CRDT update.
// A group is applied only after every fragment is authenticated and reassembled.
const CHUNK=240000,MAX=32*1024*1024,HEADER=48;
const magic=[82,89,74,50];
const digest=async data=>new Uint8Array(await crypto.subtle.digest('SHA-256',data));
const hex=data=>Array.from(data,b=>b.toString(16).padStart(2,'0')).join('');
export function createClient({doc,key,token,endpoint,fetcher=fetch}){
 let busy=null,cursor=0,lastSent=null,pending=null;
 const groups=new Map(),completed=new Set();
 const headers={Authorization:'Bearer '+token};
 async function request(url,options={}){const r=await fetcher(url,{...options,headers:{...headers,...options.headers},cache:'no-store'});if(!r.ok)throw Error('Relay HTTP '+r.status);return r.json();}
 async function frame(state,hash,index,total){
  const payload=state.subarray(index*CHUNK,(index+1)*CHUNK);
  const plain=new Uint8Array(HEADER+payload.length);plain.set(magic);plain.set(hash,4);
  const view=new DataView(plain.buffer);view.setUint32(36,index);view.setUint32(40,total);view.setUint32(44,state.length);plain.set(payload,HEADER);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain));
  const bytes=new Uint8Array(12+cipher.length);bytes.set(iv);bytes.set(cipher,12);
  return {bytes,id:hex(await digest(bytes))};
 }
 async function receive(plain){
  if(!magic.every((b,i)=>plain[i]===b)){Y.applyUpdate(doc,plain,'remote');return;}
  if(plain.length<HEADER)throw Error('Invalid fragment');
  const hash=hex(plain.subarray(4,36)),v=new DataView(plain.buffer,plain.byteOffset,plain.byteLength),index=v.getUint32(36),total=v.getUint32(40),length=v.getUint32(44);
  if(!length||length>MAX||total!==Math.ceil(length/CHUNK)||index>=total||plain.length!==HEADER+Math.min(CHUNK,length-index*CHUNK))throw Error('Invalid fragment bounds');
  if(completed.has(hash))return;
  let g=groups.get(hash);
  if(!g){if(groups.size>=16)throw Error('Too many incomplete updates');g={length,total,parts:new Map()};groups.set(hash,g);}
  if(g.length!==length||g.total!==total)throw Error('Inconsistent fragments');
  const payload=plain.slice(HEADER),old=g.parts.get(index);
  if(old&&hex(await digest(old))!==hex(await digest(payload)))throw Error('Conflicting fragment');
  g.parts.set(index,payload);
  if(g.parts.size===total){const state=new Uint8Array(length);for(const [i,p] of g.parts)state.set(p,i*CHUNK);if(hex(await digest(state))!==hash)throw Error('Invalid reconstructed update');Y.applyUpdate(doc,state,'remote');groups.delete(hash);completed.add(hash);}
 }
 async function exchange(){
  // Finish an interrupted group before starting a new one, even if the doc changed.
  const state=Y.encodeStateAsUpdate(doc),hash=await digest(state),stateId=hex(hash);
  if(!pending&&stateId!==lastSent){
   if(state.length>MAX)throw Error('Experimental snapshot exceeds 32 MiB limit');
   pending={state,hash,stateId,index:0,total:Math.ceil(state.length/CHUNK),frame:null};
  }
  while(pending){
   if(!pending.frame)pending.frame=await frame(pending.state,pending.hash,pending.index,pending.total);
   const ack=await request(endpoint,{method:'POST',body:pending.frame.bytes,headers:{'Content-Type':'application/octet-stream'}});
   if(ack.id!==pending.frame.id||!Number.isSafeInteger(ack.seq)||ack.seq<1)throw Error('Invalid acknowledgement');
   pending.index++;pending.frame=null;
   if(pending.index===pending.total){lastSent=pending.stateId;pending=null;}
  }
  for(let page=0;page<1000;page++){
   const result=await request(endpoint+'?after='+cursor);
   if(!Array.isArray(result.updates)||typeof result.more!=='boolean')throw Error('Invalid page');
   let next=cursor;
   for(const update of result.updates){
    if(!Number.isSafeInteger(update.seq)||update.seq<=next)throw Error('Invalid sequence');
    const bytes=Uint8Array.from(atob(update.envelope),x=>x.charCodeAt(0));
    if(bytes.length<28||bytes.length>262144||hex(await digest(bytes))!==update.id)throw Error('Invalid envelope');
    const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12)));
    await receive(plain);next=update.seq;
   }
   if(result.cursor!==next||(result.more&&next===cursor))throw Error('Invalid cursor');
   cursor=next;if(!result.more)return {cursor};
  }
  throw Error('Pagination limit');
 }
 return {sync(){if(!busy)busy=exchange().finally(()=>{busy=null;});return busy;}};
}
