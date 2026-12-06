// No credential access, enrollment or writes to the original stores.
export function attachProductionLifecycle({legacySession,open,win,doc,interval=30000,onStatus=()=>{}}){
 if(!legacySession?.subscribe||typeof open!=='function'||!Number.isInteger(interval)||interval<10000)throw Error('Invalid lifecycle');
 let active=null,activeGeneration=-1,closed=false,generation=0,chain=Promise.resolve(),inflight=null;
 const report=value=>{try{onStatus(value);}catch{}};
 function schedule(){
  if(closed||!legacySession.available()||!active||activeGeneration!==generation||doc.hidden||inflight)return;
  const session=active,at=generation;
  inflight=Promise.resolve().then(()=>{if(!closed&&at===generation&&active===session)return session.tick();})
   .then(status=>{if(status&&at===generation&&!closed)report(status);})
   .catch(()=>{if(at===generation&&!closed)report({state:'retry'});})
   .finally(()=>{inflight=null;});
 }
 function transition(available){
  const at=++generation;
  chain=chain.catch(()=>{}).then(async()=>{
   if(active){const old=active;active=null;try{await old.close();}catch{report({state:'close-error'});}}
   if(closed||at!==generation||!available||!legacySession.available())return;
   try{
    const next=await open();
    if(closed||at!==generation||!legacySession.available()){await next.close();return;}
    active=next;activeGeneration=at;schedule();
   }catch{if(at===generation&&!closed)report({state:'setup-required'});}
  });
  return chain;
 }
 const unsubscribe=legacySession.subscribe(transition);
 const timer=win.setInterval(schedule,interval);
 win.addEventListener('online',schedule);win.addEventListener('focus',schedule);doc.addEventListener('visibilitychange',schedule);
 void transition(legacySession.available());
 return {
  ready:()=>chain,
  async queue(revision){if(closed||!legacySession.available()||!active||activeGeneration!==generation)throw Error('Private sync unavailable; preserve original');const id=await active.queue(revision);schedule();return id;},
  async read(){if(closed||!legacySession.available()||!active||activeGeneration!==generation)throw Error('Private sync unavailable');return active.read();},
  async close(){
   if(closed)return chain;
   closed=true;unsubscribe();win.clearInterval(timer);
   win.removeEventListener('online',schedule);win.removeEventListener('focus',schedule);doc.removeEventListener('visibilitychange',schedule);
   await transition(false);
  }
 };
}
