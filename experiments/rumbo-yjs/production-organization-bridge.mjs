import {planCollectionReconciliation} from './production-collection-reconcile.mjs';
const schema={projects:['id',1000],reviews:['date',2000],plans:['week',500],parks:['id',10000]};
const key='rumbo-organizacion-v1';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export async function planOrganization({state,revisions,deviceId,vaultId,crypto=globalThis.crypto}){
 const next={...state},outgoing=[],conflicts=[],checkpoints={};
 for(const [field,[idKey,limit]] of Object.entries(schema)){
  if(!Array.isArray(state[field]))throw Error('Invalid organization collection');
  const valid=x=>x&&typeof x.id==='string'&&x.id.length>0&&x.row&&x.row[idKey]===x.id;
  const p=await planCollectionReconciliation({sessions:state[field].map(row=>({id:row[idKey],row})),revisions,checkpoint:state.privateOrganizationSync?.[field],deviceId,vaultId,crypto,prefix:'organization-'+field+':',revisionPrefix:'org-'+field+':',valid,limit});
  next[field]=p.sessions.map(x=>x.row);outgoing.push(...p.outgoing);conflicts.push(...p.conflicts);checkpoints[field]=p.checkpoint;
 }
 next.privateOrganizationSync=checkpoints;
 return {next,outgoing,conflicts};
}
export function attachOrganizationBridge({win,storage,session,deviceId,vaultId,legacySession,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return report({state:'pending',reason:'locked'});
   const api=win.RumboOrganization;if(!api?.applySyncedOrganization)return {state:'unavailable'};
   const raw=storage.getItem(key),state=raw===null?api.getSnapshot():JSON.parse(raw);
   const {revisions}=await session.readWithQueued();
   const plan=await planOrganization({state,revisions,deviceId,vaultId,crypto:win.crypto??globalThis.crypto});
   const available=()=>!closed&&legacySession.available()&&storage.getItem(key)===raw;
   if(!available())return report({state:'pending',reason:'organization-change'});
   for(const r of plan.outgoing){if(!available())return report({state:'pending',reason:'organization-change'});await session.queue(r);}
   if(!available()||(!same(state,plan.next)&&!api.applySyncedOrganization(raw,plan.next)))return report({state:'pending',reason:'organization-change'});
   return report(plan.conflicts.length?{state:'pending',reason:'organization-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length});
  }).catch(()=>report({state:'pending',reason:'organization-capture'}));
  return chain;
 }
 const saved=()=>{void capture();};
 win.addEventListener('rumbo:organization-saved',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:organization-saved',saved);await chain;}};
}
