import {flushOutbox,pending,confirmed,retireConfirmed} from './revision-outbox.mjs';
// Private encrypted sync lifecycle. No UI, credentials or production endpoint.
export function createPrivateCoordinator({outbox,transport,store,online=()=>globalThis.navigator?.onLine!==false,clock=()=>Date.now(),notify=()=>{},onError=()=>{}}){
 let running=null,failures=0,retryAt=0,stopped=false;
 const publish=status=>{try{notify(status);}catch{}return status;};
 async function cycle(){
  if(stopped)return publish({state:'stopped'});
  if(!online())return publish({state:'offline'});
  if(clock()<retryAt)return publish({state:'retry',retryAt});
  publish({state:'syncing'});
  try{
   const sent=await flushOutbox(outbox,transport,{limit:20,retainConfirmed:true});
   const received=await transport.pull({maxPages:10});
   const local=await store.read();
   // Cursor alone is not proof of receipt: verify each acknowledged revision
   // against the authenticated encrypted envelope and local revision graph.
   const receipts=await confirmed(outbox),retired=[];
   for(const receipt of receipts){
    if(receipt.seq>local.cursor)continue;
    if(await transport.verifyReceipt(receipt,local))retired.push(receipt.id);
   }
   if(retired.length)await retireConfirmed(outbox,retired);
   const remaining=(await pending(outbox)).length,unverified=(await confirmed(outbox)).length;
   failures=0;retryAt=0;
   return publish({state:remaining||unverified||received.more?'pending':'synced',sent:sent.sent,remaining,unverified,cursor:local.cursor});
  }catch(error){
   try{onError(error);}catch{}
   failures++;retryAt=clock()+Math.min(300000,1000*2**Math.min(failures-1,9));
   return publish({state:'retry',retryAt});
  }
 }
 return {tick(){if(running)return running;running=cycle().finally(()=>{running=null;});return running;},stop(){stopped=true;},resume(){stopped=false;}};
}
