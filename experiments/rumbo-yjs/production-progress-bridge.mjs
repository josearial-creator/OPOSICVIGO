import {planCollectionReconciliation} from './production-collection-reconcile.mjs';
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const configs={
 path:{key:'rumbo-mi-camino-v1',event:'rumbo:path-saved',api:'RumboPathSync',fields:{days:['map',10000]},checkpoint:'privatePathSync'},
 replica:{key:'rumbo-replica-v1',event:'rumbo:replica-saved',api:'RumboReplicaSync',fields:{notes:['map',10000],favorites:['observation',2500]},checkpoint:'privateReplicaSync'},
 prep:{key:'rumbo-preparacion-v1',event:'rumbo:preparation-saved',api:'RumboPreparationSync',fields:{units:['observation',15000],totals:['map',5]},checkpoint:'privatePreparationSync'}
};
export async function planProgress({kind,state,revisions,deviceId,vaultId,crypto=globalThis.crypto}){
 const c=configs[kind];if(!c)throw Error('Unknown progress module');
 const next={...state},outgoing=[],conflicts=[],checkpoints={};
 for(const [field,[type,limit]] of Object.entries(c.fields)){
  const value=state[field],map=type==='map';
  if(map?(!value||typeof value!=='object'||Array.isArray(value)):!Array.isArray(value))throw Error('Invalid collection');
  const records=map?Object.entries(value).map(([id,row])=>({id,row})):value.map(row=>({id:canonical(row),row}));
  const valid=x=>x&&typeof x.id==='string'&&x.id.length>0&&Object.hasOwn(x,'row')&&(map||canonical(x.row)===x.id);
  const p=await planCollectionReconciliation({sessions:records,revisions,checkpoint:state[c.checkpoint]?.[field],deviceId,vaultId,crypto,prefix:kind+'-'+field+':',revisionPrefix:kind+'-rev-'+field+':',valid,limit});
  next[field]=map?Object.fromEntries(p.sessions.map(x=>[x.id,x.row])):p.sessions.map(x=>x.row);
  outgoing.push(...p.outgoing);conflicts.push(...p.conflicts);checkpoints[field]=p.checkpoint;
 }
 next[c.checkpoint]=checkpoints;return {next,outgoing,conflicts};
}
export function attachProgressBridge({kind,win,storage,session,deviceId,vaultId,legacySession,onStatus=()=>{}}){
 const c=configs[kind];if(!c)throw Error('Unknown progress module');
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return report({state:'pending',reason:'locked'});
   const api=win[c.api];if(!api?.apply)return {state:'unavailable'};
   const raw=storage.getItem(c.key),state=raw===null?api.read():JSON.parse(raw);
   const {revisions}=await session.readWithQueued();
   const plan=await planProgress({kind,state,revisions,deviceId,vaultId,crypto:win.crypto??globalThis.crypto});
   const available=()=>!closed&&legacySession.available()&&storage.getItem(c.key)===raw;
   for(const r of plan.outgoing){if(!available())return report({state:'pending',reason:kind+'-change'});await session.queue(r);}
   if(!available()||(JSON.stringify(state)!==JSON.stringify(plan.next)&&!api.apply(raw,plan.next)))return report({state:'pending',reason:kind+'-change'});
   return report(plan.conflicts.length?{state:'pending',reason:kind+'-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length});
  }).catch(()=>report({state:'pending',reason:kind+'-capture'}));return chain;
 }
 const saved=()=>{void capture();};win.addEventListener(c.event,saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener(c.event,saved);await chain;}};
}
