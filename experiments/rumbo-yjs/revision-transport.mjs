import {envelopeId} from './revision-envelope.mjs';
import {readEncryptedStore} from './encrypted-store.mjs';
import {readRevisionStore} from './revision-store.mjs';
import {receiveEncryptedPage} from './receive-encrypted.mjs';
// Explicit synthetic-only transport. No production URL or token is embedded.
export function createTransport({baseUrl,token,fetcher=globalThis.fetch,crypto=globalThis.crypto,encrypted=false}){
 const base=new URL(baseUrl);
 if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||base.hostname==='rumbo-moderno-pruebas.pages.dev'||base.hostname.endsWith('.vercel.app')||typeof token!=='string'||token.length<32)throw Error('Invalid isolated relay configuration');
 const endpoint=new URL('/updates',base);
 const headers={Authorization:'Bearer '+token};
 async function request(url,init){
  const res=await fetcher(url,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('Relay HTTP '+res.status);
  return res.json();
 }
 return {
  // Retrying requires the same encrypted bytes, not a freshly sealed revision.
  async send(envelope){
   const bytes=new Uint8Array(envelope.bytes),id=await envelopeId(bytes,crypto);
   if(id!==envelope.id)throw Error('Invalid outgoing envelope');
   const ack=await request(endpoint.href,{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream'},body:bytes});
   if(ack.id!==id||!Number.isSafeInteger(ack.seq)||ack.seq<1)throw Error('Invalid relay acknowledgement');
   return {id,seq:ack.seq};
  },
  async pull({db,key,maxPages=10}){
   if(!Number.isInteger(maxPages)||maxPages<1||maxPages>50)throw Error('Invalid page budget');
   let last;
   for(let i=0;i<maxPages;i++){
    const {cursor}=encrypted?await readEncryptedStore(db,key,crypto):await readRevisionStore(db);
    const url=new URL(endpoint);url.searchParams.set('after',String(cursor));
    const page=await request(url.href,{method:'GET',headers});
    last=await receiveEncryptedPage({db,page,key,crypto,encrypted,expectedCursor:cursor});
    if(!last.more)return {cursor:last.cursor,more:false,pages:i+1};
   }
   return {cursor:last.cursor,more:true,pages:maxPages};
  }
 };
}
