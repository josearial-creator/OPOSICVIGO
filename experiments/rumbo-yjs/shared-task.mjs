import {createRevision,inspectRevisions} from './record-revisions.mjs';
import {planResolution,resolveRecord} from './conflict-resolution.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function validateSharedTask(input){
 const r=createRevision(input);
 if(!r.recordId.startsWith('synthetic-task:')||!uuid.test(r.recordId.slice(15))||!uuid.test(r.revisionId)||!/^[a-f0-9]{64}$/.test(r.deviceId)||!r.parents.every(p=>uuid.test(p)))throw Error('Invalid synthetic task');
 if(!r.deleted){
  const v=r.value;
  if(Object.keys(v).sort().join(',')!=='done,kind,minutes'||v.kind!=='synthetic-task-v1'||![15,30,35,45].includes(v.minutes)||typeof v.done!=='boolean')throw Error('Invalid synthetic task');
 }
 return r;
}
export function sharedTaskStates(rows){
 const groups=new Map();
 for(const row of rows){
  if(!row.taskRevision)continue;
  const r=validateSharedTask(row.taskRevision);
  if(!groups.has(r.recordId))groups.set(r.recordId,[]);
  groups.get(r.recordId).push(r);
 }
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([id,revisions])=>({id,revisions,graph:inspectRevisions(id,revisions),plan:planResolution(id,revisions)}));
}
export function createSharedTask(deviceId,crypto=globalThis.crypto){
 return validateSharedTask({recordId:'synthetic-task:'+crypto.randomUUID(),revisionId:crypto.randomUUID(),deviceId,at:new Date().toISOString(),value:{kind:'synthetic-task-v1',minutes:15,done:false}});
}
export function editSharedTask(state,deviceId,change,crypto=globalThis.crypto){
 if(state.graph.state!=='current')throw Error('Task not editable');
 const head=state.graph.heads[0];
 return validateSharedTask({recordId:state.id,revisionId:crypto.randomUUID(),deviceId,parents:[head.revisionId],at:new Date().toISOString(),...(change.deleted===true?{deleted:true}:{value:{...head.value,...change}})});
}
export function resolveSharedTask(state,deviceId,expectedHeads,choice,crypto=globalThis.crypto){
 return validateSharedTask(resolveRecord({recordId:state.id,revisions:state.revisions,expectedHeads,revisionId:crypto.randomUUID(),deviceId,at:new Date().toISOString(),choice}));
}
