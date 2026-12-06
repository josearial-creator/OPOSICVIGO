import {planCollectionReconciliation} from './production-collection-reconcile.mjs';
const schema={entries:2000,questionnaires:300,hypotheses:100,historySeen:100000};
export async function planObservatory({state,revisions,deviceId,vaultId,crypto=globalThis.crypto}){
 if(state?.version!==1)throw Error('Invalid observatory');
 const next={...state},checkpoint={},outgoing=[],conflicts=[];
 for(const [field,limit] of Object.entries(schema)){
  const seen=field==='historySeen',rows=state[field]??(seen?[]:null);
  if(!Array.isArray(rows))throw Error('Invalid observatory collection');
  const sessions=rows.map(row=>({id:seen?row:row.id,row}));
  const valid=x=>!!x&&typeof x.id==='string'&&x.id.length>0&&(seen?x.row===x.id&&/^history-[a-f0-9]{64}-[a-z]+$/.test(x.id):x.row?.id===x.id);
  const p=await planCollectionReconciliation({sessions,revisions,checkpoint:state.privateObservatorySync?.[field],deviceId,vaultId,crypto,prefix:'obs-'+field+':',revisionPrefix:'obs-rev-'+field+':',valid,limit});
  // Seen history identifiers are never forgotten, even if a remote deletion exists.
  next[field]=seen?[...new Set([...rows,...p.sessions.map(x=>x.row)])]:p.sessions.map(x=>x.row);
  checkpoint[field]=p.checkpoint;outgoing.push(...p.outgoing);conflicts.push(...p.conflicts);
 }
 next.privateObservatorySync=checkpoint;return {next,outgoing,conflicts};
}
export function attachObservatoryBridge({win,session,deviceId,vaultId,legacySession,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return {state:'unavailable'};
   const api=win.RumboObservatorySync,snapshot=api?.read();if(!snapshot)return {state:'unavailable'};
   const {raw,state}=snapshot,{revisions}=await session.readWithQueued();
   const plan=await planObservatory({state,revisions,deviceId,vaultId,crypto:win.crypto??globalThis.crypto});
   const available=()=>!closed&&legacySession.available()&&api.matches(raw);
   for(const r of plan.outgoing){if(!available())return report({state:'pending',reason:'observatory-change'});await session.queue(r);}
   if(!available()||(JSON.stringify(state)!==JSON.stringify(plan.next)&&!await api.apply(raw,plan.next,available)))return report({state:'pending',reason:'observatory-change'});
   return report(plan.conflicts.length?{state:'pending',reason:'observatory-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length});
  }).catch(()=>report({state:'pending',reason:'observatory-capture'}));return chain;
 }
 const saved=()=>{void capture();};win.addEventListener('rumbo:observatory-saved',saved);win.addEventListener('rumbo:observatory-opened',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:observatory-saved',saved);win.removeEventListener('rumbo:observatory-opened',saved);await chain;}};
}
