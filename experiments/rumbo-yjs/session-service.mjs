import {createDurableRegistry} from './durable-device-registry.mjs';
// Synthetic-only session policy. Same transactional storage as device registry.
// HTTP cookie handling, rate limits and authorization of actual data operations
// are deliberately outside this module.
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const enc=new TextEncoder();
export function createSessionService({storage,vaultId,crypto=globalThis.crypto,clock=()=>Date.now(),ttl=3600000}){
 if(typeof vaultId!=='string'||!/^[a-f0-9]{32}$/.test(vaultId)||!Number.isSafeInteger(ttl)||ttl<1000||ttl>86400000)throw Error('Invalid session configuration');
 const registry=createDurableRegistry({storage,vaultId,crypto,clock});
 const registryKey='experimental-device-registry:'+vaultId;
 const sessionKey='experimental-sessions:'+vaultId;
 const read=async tx=>await tx.get(sessionKey)??[];
 const active=async(tx,id)=>{const state=await tx.get(registryKey);if(!state?.devices?.some(d=>d.id===id&&!d.revoked))throw Error('Device not authorized');};
 async function digest(token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('Invalid session');
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode('rumbo:synthetic:session:v1:'+vaultId+':'+token))));
 }
 async function fresh(){
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  return {token,hash:await digest(token)};
 }
 function prune(rows,now){return rows.filter(r=>r.expiresAt>now);}
 return {
  async login(proof){
   const {deviceId}=await registry.authenticate(proof);
   const {token,hash}=await fresh();
   const expiresAt=await storage.transaction(async tx=>{
    await active(tx,deviceId);
    const now=clock(),rows=prune(await read(tx),now).filter(r=>r.deviceId!==deviceId);
    rows.push({hash,deviceId,expiresAt:now+ttl});
    await tx.put(sessionKey,rows);return now+ttl;
   });
   return {token,expiresAt};
  },
  async authorize(token){
   const hash=await digest(token);
   return storage.transaction(async tx=>{
    const row=(await read(tx)).find(r=>r.hash===hash&&r.expiresAt>clock());
    if(!row)throw Error('Invalid session');
    await active(tx,row.deviceId);
    return {vaultId,deviceId:row.deviceId,expiresAt:row.expiresAt};
   });
  },
  async renew(token){
   const hash=await digest(token),next=await fresh();
   const expiresAt=await storage.transaction(async tx=>{
    const now=clock(),rows=prune(await read(tx),now),row=rows.find(r=>r.hash===hash);
    if(!row)throw Error('Invalid session');
    await active(tx,row.deviceId);
    row.hash=next.hash;row.expiresAt=now+ttl;await tx.put(sessionKey,rows);return row.expiresAt;
   });
   return {token:next.token,expiresAt};
  },
  async logout(token){
   const hash=await digest(token);
   await storage.transaction(async tx=>{await tx.put(sessionKey,(await read(tx)).filter(r=>r.hash!==hash));});
  }
 };
}
