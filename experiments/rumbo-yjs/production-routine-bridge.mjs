import {planCollectionReconciliation} from './production-collection-reconcile.mjs';
const key='rumbo-rutinas-hoy-v1';
const valid=x=>x&&typeof x.id==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.id)&&x.row&&Array.isArray(x.row.routines)&&Array.isArray(x.row.pauses);
export async function planRoutines({state,revisions,deviceId,vaultId,crypto=globalThis.crypto}){
 if(state?.version!==1||!state.days||typeof state.days!=='object'||Array.isArray(state.days))throw Error('Invalid routines');
 const p=await planCollectionReconciliation({sessions:Object.entries(state.days).map(([id,row])=>({id,row})),revisions,checkpoint:state.privateRoutineSync,deviceId,vaultId,crypto,prefix:'routine-day:',revisionPrefix:'routine:',valid,limit:730});
 return {next:{...state,days:Object.fromEntries(p.sessions.map(x=>[x.id,x.row])),privateRoutineSync:p.checkpoint},outgoing:p.outgoing,conflicts:p.conflicts};
}
export function attachRoutineBridge({win,storage,session,deviceId,vaultId,legacySession,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return report({state:'pending',reason:'locked'});
   const api=win.RumboTodayRoutines;if(!api?.applySyncedRoutines)return {state:'unavailable'};
   const raw=storage.getItem(key),state=raw===null?api.getStore():JSON.parse(raw);
   const {revisions}=await session.readWithQueued();
   const plan=await planRoutines({state,revisions,deviceId,vaultId,crypto:win.crypto??globalThis.crypto});
   const available=()=>!closed&&legacySession.available()&&storage.getItem(key)===raw;
   for(const r of plan.outgoing){if(!available())return report({state:'pending',reason:'routine-change'});await session.queue(r);}
   if(!available()||(JSON.stringify(state)!==JSON.stringify(plan.next)&&!api.applySyncedRoutines(raw,plan.next)))return report({state:'pending',reason:'routine-change'});
   return report(plan.conflicts.length?{state:'pending',reason:'routine-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length});
  }).catch(()=>report({state:'pending',reason:'routine-capture'}));return chain;
 }
 const saved=()=>{void capture();};
 win.addEventListener('rumbo:routines-saved',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:routines-saved',saved);await chain;}};
}
