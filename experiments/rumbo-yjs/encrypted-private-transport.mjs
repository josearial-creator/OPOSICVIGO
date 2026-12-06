import {envelopeId,openRevision} from './revision-envelope.mjs';
// Adapter between an authenticated client and an encrypted revision store.
// No endpoint, credentials, production activation or legacy writes.
export function createEncryptedPrivateTransport({client,store,key,crypto=globalThis.crypto,mode='synthetic'}){
 if(!['synthetic','production'].includes(mode))throw Error('Invalid transport mode');
 if(typeof client?.append!=='function'||typeof client?.pull!=='function'||typeof store?.read!=='function'||typeof store?.commit!=='function')throw Error('Invalid transport dependencies');
 return {
  async send(envelope){
   const bytes=new Uint8Array(envelope.bytes);
   if(bytes.length>65536)throw Error('Envelope exceeds relay limit');
   const id=await envelopeId(bytes,crypto);
   if(id!==envelope.id)throw Error('Invalid outgoing envelope');
   await openRevision(bytes,id,key,crypto,mode);
   const ack=await client.append(bytes);
   if(ack?.id!==id||!Number.isSafeInteger(ack.seq)||ack.seq<1)throw Error('Invalid acknowledgement');
   return {id,seq:ack.seq};
  },
  async verifyReceipt(receipt,state){
   if(!Number.isSafeInteger(receipt?.seq)||receipt.seq<1||receipt.seq>state.cursor)return false;
   const {revision}=await openRevision(new Uint8Array(receipt.bytes),receipt.id,key,crypto,mode);
   return state.revisions.some(r=>r.revisionId===revision.revisionId&&JSON.stringify(r)===JSON.stringify(revision));
  },
  async pull({maxPages=10}={}){
   if(!Number.isInteger(maxPages)||maxPages<1||maxPages>50)throw Error('Invalid page budget');
   let last;
   for(let i=0;i<maxPages;i++){
    const {cursor}=await store.read();
    const page=await client.pull(cursor);
    if(!Array.isArray(page?.updates)||page.updates.length>20||page.cursor!==cursor+page.updates.length||typeof page.more!=='boolean'||(page.more&&!page.updates.length))throw Error('Invalid page');
    const decoded=[],updates=[];
    for(const [index,row] of page.updates.entries()){
     if(row?.seq!==cursor+index+1||typeof row.envelope!=='string'||row.envelope.length>87400)throw Error('Invalid relay row');
     const bytes=Uint8Array.from(atob(row.envelope),c=>c.charCodeAt(0));
     if(bytes.length>65536)throw Error('Envelope exceeds relay limit');
     decoded.push(await openRevision(bytes,row.id,key,crypto,mode));
     updates.push({seq:row.seq,id:row.id});
    }
    last=await store.commit({expectedCursor:cursor,page:{cursor:page.cursor,more:page.more,updates},decoded});
    if(!last.more)return {cursor:last.cursor,more:false,pages:i+1};
   }
   return {cursor:last.cursor,more:true,pages:maxPages};
  }
 };
}
