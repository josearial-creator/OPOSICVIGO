import {createRevision,inspectRevisions} from './record-revisions.mjs';
import {planResolution} from './conflict-resolution.mjs';
const prefix='assistant-task:';
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const same=(a,b)=>canonical(a)===canonical(b);
const hash=async(v,crypto)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(v)))),b=>b.toString(16).padStart(2,'0')).join('');
const validTask=t=>t&&typeof t.id==='string'&&t.id.length>0&&typeof t.text==='string'&&t.text.length>0&&t.text.length<=1000&&typeof t.done==='boolean'&&typeof t.nextStep==='string'&&t.nextStep.length<=250&&typeof t.createdAt==='string';
function index(items){
 if(!Array.isArray(items)||items.length>10000||!items.every(validTask))throw Error('Invalid tasks');
 const m=new Map(items.map(t=>[t.id,t]));
 if(m.size!==items.length)throw Error('Duplicate tasks');
 return m;
}
export async function taskRecordId(id,crypto=globalThis.crypto){return prefix+await hash(id,crypto);}
// Explicit before/after delta. Never infer deletion from initial absence.
// Baseline represents the last acknowledged local revision, not unseen remote heads.
export async function planTaskChanges({before,after,baseline,deviceId,crypto=globalThis.crypto}){
 const old=index(before),next=index(after),revisions=[];
 for(const id of new Set([...old.keys(),...next.keys()])){
  const a=old.get(id),b=next.get(id);
  if(same(a,b))continue;
  const recordId=await taskRecordId(id,crypto),parent=baseline.get(recordId);
  if(a&&(!parent||parent.deleted||!same(parent.value?.task,a)))throw Error('Unconfirmed local baseline');
  if(!a&&parent)throw Error('Existing record requires reconciliation');
  const body={recordId,deviceId,parents:parent?[parent.revisionId]:[],at:'1970-01-01T00:00:00Z',...(b?{value:{task:b}}:{deleted:true})};
  const revision=createRevision({...body,revisionId:'task:'+await hash(body,crypto)});
  if(new TextEncoder().encode(JSON.stringify(revision)).length+28>65536)throw Error('Task exceeds relay limit');
  revisions.push(revision);
 }
 return revisions;
}
// Pure receive planner: never write storage or discard unresolved revisions.
export async function reconcileTasks({state,revisions,baseline,crypto=globalThis.crypto}){
 const local=index(state.items),groups=new Map(),conflicts=[],accepted=new Map(baseline),changes=new Map();
 const localIds=new Map();
 for(const id of local.keys())localIds.set(await taskRecordId(id,crypto),id);
 for(const r of revisions){
  if(typeof r.recordId!=='string'||!r.recordId.startsWith(prefix))continue;
  if(!groups.has(r.recordId))groups.set(r.recordId,[]);
  groups.get(r.recordId).push(r);
 }
 for(const [recordId,rows] of groups){
  for(const r of rows){
   if(!r.deleted&&(!validTask(r.value?.task)||await taskRecordId(r.value.task.id,crypto)!==recordId))throw Error('Invalid remote task identity');
  }
  const graph=inspectRevisions(recordId,rows),head=graph.heads[0],base=baseline.get(recordId);
  if(graph.state==='conflict'||graph.state==='incomplete'){conflicts.push({recordId,state:graph.state,heads:graph.heads.map(r=>r.revisionId)});continue;}
  if(!head)continue;
  const id=localIds.get(recordId)??head.value?.task?.id??base?.value?.task?.id;
  const current=id===undefined?undefined:local.get(id),previous=base?.deleted?undefined:base?.value?.task,target=head.deleted?undefined:head.value.task;
  if(base&&!rows.some(r=>r.revisionId===base.revisionId&&same(r,base))){conflicts.push({recordId,state:'missing-baseline'});continue;}
  if(!same(current,previous)&&!same(current,target)){conflicts.push({recordId,state:'local-divergence'});continue;}
  if(id!==undefined&&!same(current,target))changes.set(id,target);
  accepted.set(recordId,head);
 }
 const items=state.items.flatMap(t=>changes.has(t.id)?(changes.get(t.id)?[structuredClone(changes.get(t.id))]:[]):[structuredClone(t)]);
 for(const [id,t] of changes)if(t&&!local.has(id))items.push(structuredClone(t));
 index(items);
 const removed=new Set([...changes].filter(([,t])=>!t||t.done).map(([id])=>id));
 return {state:{...structuredClone(state),items,priorityIds:state.priorityIds.filter(id=>!removed.has(id))},baseline:accepted,conflicts};
}

// Pure merge proposal for independent task fields. A complete common ancestor
// and matching task identities are mandatory; no timestamp-based winner.
export async function planCompatibleTaskMerge({recordId,revisions,deviceId,crypto=globalThis.crypto}){
 const graph=inspectRevisions(recordId,revisions);
 if(graph.state!=='conflict'||graph.heads.some(r=>r.deleted))return null;
 const mapped=revisions.map(r=>{
  if(r.deleted)return r;
  if(!validTask(r.value?.task))throw Error('Invalid remote task');
  return {...r,value:r.value.task};
 });
 for(const r of mapped)if(!r.deleted&&await taskRecordId(r.value.id,crypto)!==recordId)throw Error('Invalid remote task identity');
 const plan=planResolution(recordId,mapped);
 if(plan.state!=='mergeable'||plan.deleted||!validTask(plan.value))return null;
 const body={recordId,deviceId,parents:plan.parents,at:'1970-01-01T00:00:00Z',value:{task:plan.value}};
 const revision=createRevision({...body,revisionId:'task-merge:'+await hash(body,crypto)});
 if(new TextEncoder().encode(JSON.stringify(revision)).length+28>65536)throw Error('Task exceeds relay limit');
 return revision;
}
