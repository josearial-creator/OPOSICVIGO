import {queueTaskCapture} from './production-task-capture.mjs';
import {planTaskChanges,reconcileTasks,taskRecordId,planCompatibleTaskMerge} from './production-task-reconcile.mjs';
import {planSessionReconciliation} from './production-session-reconcile.mjs';
import {inspectRevisions} from './record-revisions.mjs';
const key='rumbo-asistente-v1';
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const same=(a,b)=>canonical(a)===canonical(b);
// Reuse the authenticated encrypted revision queue. Only the assistant's own
// guarded write API can change task state; no direct replacement of local storage.
export async function syncTaskRecords({storage,assistant,session,deviceId,vaultId,available=()=>true,crypto=globalThis.crypto}){
 const scope=vaultId+':'+deviceId,raw=storage.getItem(key);
 const state=raw===null?assistant.getSnapshot():JSON.parse(raw);
 if(!state||!Array.isArray(state.items)||!Array.isArray(state.priorityIds))throw Error('Invalid assistant state');
 const {revisions}=await session.readWithQueued();
 const groups=new Map(),byRevision=new Map(),baseline=new Map(),blocked=new Set();
 for(const r of revisions){
  if(!r.recordId.startsWith('assistant-task:'))continue;
  if(!groups.has(r.recordId))groups.set(r.recordId,[]);
  groups.get(r.recordId).push(r);byRevision.set(r.revisionId,r);
 }
 const checkpoint=state.privateTaskSync;
 if(checkpoint?.scope===scope){
  if(!Array.isArray(checkpoint.heads))throw Error('Invalid task checkpoint');
  for(const h of checkpoint.heads){
   const r=byRevision.get(h.revisionId);
   if(!r||r.recordId!==h.recordId)throw Error('Missing checkpoint revision; preserve local state');
   baseline.set(r.recordId,r);
  }
 }
 const local=new Map();
 for(const t of state.items){
  const id=await taskRecordId(t.id,crypto);
  if(local.has(id))throw Error('Duplicate local task');
  local.set(id,t);
 }
 const before=[],after=[],merges=[];
 // A missing checkpoint is not a deletion. An unmatched own revision may
 // indicate a crash between queueing and saving the checkpoint: do not resurrect.
 for(const id of new Set([...local.keys(),...baseline.keys(),...groups.keys()])){
  const current=local.get(id),base=baseline.get(id),rows=groups.get(id)||[];
  const graph=inspectRevisions(id,rows);
  if(graph.state==='incomplete'){blocked.add(id);continue;}
  if(graph.state==='conflict'){
   // Only the lexicographically first participating device proposes a merge.
   // Preserve unsaved divergence and avoid competing automatic merge branches.
   const owner=graph.heads.map(r=>r.deviceId).sort()[0];
   const localHead=graph.heads.find(r=>!r.deleted&&same(r.value.task,current));
   if(owner===deviceId&&base&&localHead&&base.revisionId===localHead.revisionId){
    const merge=await planCompatibleTaskMerge({recordId:id,revisions:rows,deviceId,crypto});
    if(merge){merges.push(merge);continue;}
   }
   blocked.add(id);continue;
  }
  const head=graph.heads[0];
  if(!base){
   if(!head&&current){after.push(current);continue;}
   if(head&&current&&same(head.value?.task,current)){baseline.set(id,head);continue;}
   if(head&&((current&&!same(head.value?.task,current))||(!current&&rows.some(r=>r.deviceId===deviceId)&&!head.deleted))){blocked.add(id);continue;}
   continue;
  }
  const previous=base.deleted?undefined:base.value.task;
  if(same(previous,current))continue;
  if(head&&same(head.deleted?undefined:head.value.task,current)){baseline.set(id,head);continue;}
  if(base.deleted&&current){blocked.add(id);continue;}
  // Do not create another branch after a partially committed local queue write.
  if(head&&head.revisionId!==base.revisionId&&head.deviceId===deviceId){blocked.add(id);continue;}
  if(previous)before.push(previous);
  if(current)after.push(current);
 }
 const outgoing=await planTaskChanges({before,after,baseline,deviceId,crypto});
 if(!available()||storage.getItem(key)!==raw)return {state:'pending',reason:'local-change'};
 for(const r of [...outgoing,...merges])await session.queue(r);
 if(!available()||storage.getItem(key)!==raw)return {state:'pending',reason:'local-change'};
 const all=[...revisions,...outgoing,...merges];
 // Newly queued revisions represent exactly the current saved local state.
 for(const r of outgoing)baseline.set(r.recordId,r);
 // Leave conflicted records untouched, retaining the existing checkpoint.
 const usable=all.filter(r=>!blocked.has(r.recordId));
 const result=await reconcileTasks({state,revisions:usable,baseline,crypto});
 const next={scope,heads:[...result.baseline].map(([recordId,r])=>({recordId,revisionId:r.revisionId})).sort((a,b)=>a.recordId.localeCompare(b.recordId))};
 const conflicts=blocked.size+result.conflicts.length;
 if(!available()||storage.getItem(key)!==raw)return {state:'pending',reason:'local-change'};
 if(!same(state.items,result.state.items)||!same(state.priorityIds,result.state.priorityIds)||!same(checkpoint,next)){
  if(!assistant.applySyncedTasks(raw,result.state.items,result.state.priorityIds,next))return {state:'pending',reason:'local-change'};
 }
 return conflicts?{state:'pending',reason:'conflict',conflicts}:{state:'queued',queued:outgoing.length+merges.length};
}
export async function syncProductivityRecords({storage,assistant,session,deviceId,vaultId,available=()=>true,crypto=globalThis.crypto}){
 const raw=storage.getItem(key),state=raw===null?assistant.getSnapshot():JSON.parse(raw);
 const {revisions}=await session.readWithQueued();
 const plan=await planSessionReconciliation({sessions:state.sessions,revisions,checkpoint:state.privateSessionSync,deviceId,vaultId,crypto});
 if(!available()||storage.getItem(key)!==raw)return {state:'pending',reason:'local-change'};
 for(const r of plan.outgoing){if(!available()||storage.getItem(key)!==raw)return {state:'pending',reason:'local-change'};await session.queue(r);}
 if(!available()||storage.getItem(key)!==raw)return {state:'pending',reason:'local-change'};
 if(!same(state.sessions,plan.sessions)||!same(state.privateSessionSync,plan.checkpoint)){
  if(!assistant.applySyncedSessions(raw,plan.sessions,plan.checkpoint))return {state:'pending',reason:'local-change'};
 }
 return plan.conflicts.length?{state:'pending',reason:'session-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length};
}
// Candidate attachment, with legacy archival fallback for clients without the real assistant API.
export function attachTaskBridge({win,storage,session,deviceId,vaultId,legacySession,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  if(closed||!legacySession.available())return Promise.resolve(report({state:'pending',reason:'locked'}));
  const raw=storage.getItem(key);
  const assistant=win.RumboAssistant;
  const integrated=Boolean(vaultId&&assistant?.applySyncedTasks&&session.readWithQueued);
  if(raw===null&&!integrated)return Promise.resolve(report({state:'empty'}));
  chain=chain.catch(()=>{}).then(async()=>{
   if(!legacySession.available())return report({state:'pending',reason:'locked'});
   try{
    if(integrated){
     const args={storage,assistant,session,deviceId,vaultId,available:()=>!closed&&legacySession.available(),crypto:win.crypto??globalThis.crypto};
     const tasks=await syncTaskRecords(args);
     if(!assistant.applySyncedSessions)return report(tasks);
     const productivity=await syncProductivityRecords(args);
     return report(tasks.state==='pending'?tasks:productivity.state==='pending'?productivity:{state:'queued',queued:tasks.queued+productivity.queued});
    }
    return report(await queueTaskCapture({raw,deviceId,session}));
   }
   catch{return report({state:'pending',reason:'capture'});}
  });
  return chain;
 }
 const saved=()=>{void capture();};
 win.addEventListener('rumbo:assistant-changed',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:assistant-changed',saved);await chain;}};
}
