// Isolated private relay core. No public route or production binding.
// Authorize and access ciphertext inside the same storage transaction.
const enc=new TextEncoder();
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
export function createPrivateRelay({storage,vaultId,crypto=globalThis.crypto,clock=()=>Date.now(),limits={maxRows:1000,maxBytes:8*1024*1024}}){
 if(typeof vaultId!=='string'||!/^[a-f0-9]{32}$/.test(vaultId))throw Error('Invalid vault');
 if(!Number.isSafeInteger(limits.maxRows)||limits.maxRows<1||limits.maxRows>100000||!Number.isSafeInteger(limits.maxBytes)||limits.maxBytes<65536||limits.maxBytes>256*1024*1024)throw Error('Invalid relay capacity');
 const {maxRows,maxBytes}=limits;
 const prefix='experimental-private-relay:'+vaultId+':';
 async function authorized(tx,hash){
  const sessions=await tx.get('experimental-sessions:'+vaultId)??[];
  const row=sessions.find(r=>r.hash===hash&&r.expiresAt>clock());
  const registry=await tx.get('experimental-device-registry:'+vaultId);
  if(!row||!registry?.devices?.some(d=>d.id===row.deviceId&&!d.revoked)||row.expiresAt<=clock())throw Error('Unauthorized');
 }
 async function digest(token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('Unauthorized');
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode('rumbo:synthetic:session:v1:'+vaultId+':'+token))));
 }
 return {
  async append(token,input){
   const hash=await digest(token);
   if(!(input instanceof Uint8Array)||input.length<29||input.length>65536)throw Error('Invalid envelope');
   const bytes=new Uint8Array(input),id=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
   return storage.transaction(async tx=>{
    await authorized(tx,hash);
    const previous=await tx.get(prefix+'id:'+id);
    if(previous!==undefined)return {id,seq:previous};
    const meta=await tx.get(prefix+'meta')??{seq:0,bytes:0};
    if(meta.seq>=maxRows||meta.bytes+bytes.length>maxBytes)throw Error('Experimental quota reached');
    const seq=meta.seq+1;
    await tx.put(prefix+'row:'+seq,{id,seq,bytes});
    await tx.put(prefix+'id:'+id,seq);
    await tx.put(prefix+'meta',{seq,bytes:meta.bytes+bytes.length});
    return {id,seq};
   });
  },
  async pull(token,after=0){
   const hash=await digest(token);
   if(!Number.isSafeInteger(after)||after<0)throw Error('Invalid cursor');
   return storage.transaction(async tx=>{
    await authorized(tx,hash);
    const meta=await tx.get(prefix+'meta')??{seq:0,bytes:0};
    if(after>meta.seq)throw Error('Invalid cursor');
    const end=Math.min(after+20,meta.seq),updates=[];
    for(let n=after+1;n<=end;n++){
     const row=await tx.get(prefix+'row:'+n);
     if(!row||row.seq!==n)throw Error('Missing relay row');
     updates.push(row);
    }
    return {updates,cursor:end,more:end<meta.seq};
   });
  }
 };
}
