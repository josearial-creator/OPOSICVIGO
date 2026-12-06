import {planCollectionReconciliation} from './production-collection-reconcile.mjs';
const schema={real:10000,sessions:15000,goals:5000};
export async function planEvolution({state,revisions,deviceId,vaultId,crypto=globalThis.crypto}){
 const next={...state},outgoing=[],conflicts=[],checkpoints={};
 for(const [field,limit] of Object.entries(schema)){
  if(!Array.isArray(state[field]))throw Error('Invalid evolution collection');
  const valid=x=>x&&typeof x.id==='string'&&x.id.length>0&&x.row?.id===x.id;
  const p=await planCollectionReconciliation({sessions:state[field].map(row=>({id:row.id,row})),revisions,checkpoint:state.privateEvolutionSync?.[field],deviceId,vaultId,crypto,prefix:'evolution-'+field+':',revisionPrefix:'ev-'+field+':',valid,limit});
  next[field]=p.sessions.map(x=>x.row);outgoing.push(...p.outgoing);conflicts.push(...p.conflicts);checkpoints[field]=p.checkpoint;
 }
 next.privateEvolutionSync=checkpoints;
 return {next,outgoing,conflicts};
}
export function attachEvolutionBridge({win,storage,session,deviceId,vaultId,legacySession,onStatus=()=>{}}){
 const key='rumbo-evolucion-v1';
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return report({state:'pending',reason:'locked'});
   const api=win.RumboEvolutionStore;if(!api?.applySyncedEvolution)return {state:'unavailable'};
   const raw=storage.getItem(key);if(raw===null)return {state:'empty'};
   const state=JSON.parse(raw),{revisions}=await session.readWithQueued();
   const plan=await planEvolution({state,revisions,deviceId,vaultId,crypto:win.crypto??globalThis.crypto});
   const available=()=>!closed&&legacySession.available()&&storage.getItem(key)===raw;
   if(!available())return report({state:'pending',reason:'evolution-change'});
   for(const r of plan.outgoing){if(!available())return report({state:'pending',reason:'evolution-change'});await session.queue(r);}
   if(!available()||(JSON.stringify(state)!==JSON.stringify(plan.next)&&!api.applySyncedEvolution(raw,plan.next)))return report({state:'pending',reason:'evolution-change'});
   return report(plan.conflicts.length?{state:'pending',reason:'evolution-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length});
  }).catch(()=>report({state:'pending',reason:'evolution-capture'}));return chain;
 }
 const saved=()=>{void capture();};
 win.addEventListener('rumbo:evolution-changed',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:evolution-changed',saved);await chain;}};
}
