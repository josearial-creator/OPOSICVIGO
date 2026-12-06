import {planImmutableRecords} from './production-history-bridge.mjs';
// Archive server envelopes, not mutable ABCD state. A missing row never
// implies deletion; the old endpoint remains authoritative until cutover.
export function validTrainingEnvelope(e){
 return !!e&&e.version===1&&typeof e.id==='string'&&/^[a-f0-9-]{36}$/.test(e.id)&&typeof e.date==='string'&&Number.isFinite(Date.parse(e.date))&&['salt','iv','cipher'].every(k=>typeof e[k]==='string'&&e[k].length>0&&/^[A-Za-z0-9+/]+={0,2}$/.test(e[k]))&&e.salt.length<=64&&e.iv.length<=64&&e.cipher.length<=65536;
}
export function planTrainingArchive(args){return planImmutableRecords({...args,valid:validTrainingEnvelope,prefix:'training-envelope:',revisionPrefix:'training-archive:',limit:10000});}
export function attachTrainingArchive({win,session,deviceId,legacySession,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return {state:'unavailable'};
   const api=win.RumboTrainingArchive,snapshot=api?.read();if(!snapshot)return {state:'unavailable'};
   const {revisions}=await session.readWithQueued();
   const plan=await planTrainingArchive({entries:snapshot,revisions,deviceId,crypto:win.crypto??globalThis.crypto});
   const available=()=>!closed&&legacySession.available()&&api.matches(snapshot);
   for(const r of plan.outgoing){if(!available())return report({state:'pending',reason:'training-change'});await session.queue(r);}
   // Never replay archival data into the legacy API, including previously deleted rows.
   return report(plan.conflicts.length?{state:'pending',reason:'training-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length,archivalOnly:true});
  }).catch(()=>report({state:'pending',reason:'training-archive'}));return chain;
 }
 const saved=()=>{void capture();};win.addEventListener('rumbo:training-loaded',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:training-loaded',saved);await chain;}};
}
