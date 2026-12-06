import {projectLegacyRecords,reconstructLegacyRecords} from './production-legacy-projection.mjs';
import {createRevision} from './record-revisions.mjs';
const source='rumbo-asistente-v1',enc=new TextEncoder();
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const digest=async(s,crypto)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
// Content-addressed immutable capture, not a mutable remote authority.
// Identical snapshots on the same device yield identical logical revision IDs.
export async function planTaskCapture(raw,deviceId,crypto=globalThis.crypto){
 if(typeof raw!=='string'||!/^[a-f0-9]{64}$/.test(deviceId))throw Error('Invalid capture input');
 const projection=await projectLegacyRecords({getItem:k=>k===source?raw:null},crypto);
 if(canonical(reconstructLegacyRecords(projection)[source])!==canonical(JSON.parse(raw)))throw Error('Incomplete projection');
 const captureId=await digest(canonical(JSON.parse(raw)),crypto);
 const rows=[...projection.records.map(r=>({name:r.recordId,value:r.value})),{name:'layout',value:{layout:projection.layouts[0]}}];
 const revisions=[],pending=[];
 for(const row of rows){
  const recordId='task-capture:'+await digest(JSON.stringify([captureId,row.name]),crypto);
  const revision=createRevision({recordId,revisionId:'capture:'+await digest(JSON.stringify([recordId,deviceId]),crypto),deviceId,at:'1970-01-01T00:00:00.000Z',value:{captureId,name:row.name,payload:row.value}});
  if(enc.encode(JSON.stringify(revision)).length+28>65536)pending.push(row.name);
  else revisions.push(revision);
 }
 // No partial capture submitted if any member exceeds the limit.
 return {captureId,revisions:pending.length?[]:revisions,pending,complete:false};
}
export async function queueTaskCapture({raw,deviceId,session,crypto=globalThis.crypto}){
 const plan=await planTaskCapture(raw,deviceId,crypto);
 if(plan.pending.length)return {state:'pending',reason:'size',count:plan.pending.length};
 let queued=0;
 try{for(const r of plan.revisions){await session.queue(r);queued++;}}
 catch{return {state:'pending',reason:'queue',queued,total:plan.revisions.length};}
 return {state:'queued',queued,total:plan.revisions.length,captureId:plan.captureId};
}
