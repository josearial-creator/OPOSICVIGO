import {flushOutbox,pending} from './revision-outbox.mjs';
// Synthetic-only coordinator. Does not capture edits or run outside the open page.
export function createCoordinator({db,outbox,transport,key,online=()=>globalThis.navigator?.onLine!==false,clock=()=>Date.now(),notify=()=>{},onError=()=>{}}){
 let running=null,failures=0,retryAt=0,stopped=false;
 const publish=status=>{try{notify(status);}catch{}return status;};
 async function cycle(){
  if(stopped)return publish({state:'stopped'});
  if(!online())return publish({state:'offline'});
  if(clock()<retryAt)return publish({state:'retry',retryAt});
  publish({state:'syncing'});
  try{
   const sent=await flushOutbox(outbox,transport,{limit:20});
   const received=await transport.pull({db,key,maxPages:10});
   failures=0;retryAt=0;
   const remaining=(await pending(outbox)).length;
   return publish({state:remaining||received.more?'pending':'synced',sent:sent.sent,remaining,cursor:received.cursor,more:received.more});
  }catch(error){
   try{onError(error);}catch{}
   failures++;retryAt=clock()+Math.min(300000,1000*2**Math.min(failures-1,9));
   return publish({state:'retry',retryAt});
  }
 }
 return {
  tick(){if(running)return running;running=cycle().finally(()=>{running=null;});return running;},
  stop(){stopped=true;},
  resume(){stopped=false;}
 };
}
// Host owns lifecycle; periodic ticks and connectivity events share one coordinator.
export function startCoordinator(coordinator,{events=globalThis,interval=15000,setIntervalFn=setInterval,clearIntervalFn=clearInterval}={}){
 if(!Number.isInteger(interval)||interval<1000||interval>300000)throw Error('Invalid interval');
 const tick=()=>{void coordinator.tick();};
 const timer=setIntervalFn(tick,interval);events.addEventListener('online',tick);
 tick();
 return ()=>{clearIntervalFn(timer);events.removeEventListener('online',tick);coordinator.stop();};
}
