import {createRevision} from './record-revisions.mjs';
import {projectLegacyRecords,reconstructLegacyRecords} from './production-legacy-projection.mjs';
import {capturePrivateBlobs,restorePrivateBlob} from './production-private-archive.mjs';
const enc=new TextEncoder();
const hash=async (s,crypto)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export const MODULE_EVENTS=Object.freeze({
 'rumbo:assistant-changed':['rumbo-asistente-v1'],
 'rumbo:projects-updated':['rumbo-organizacion-v1'],
 'rumbo:organization-saved':['rumbo-organizacion-v1'],
 'rumbo:evolution-changed':['rumbo-evolucion-v1'],
 'rumbo:historial-actualizado':['rumbo-historial-importado-v1'],
 'rumbo:routines-saved':['rumbo-rutinas-hoy-v1'],
 'rumbo:path-saved':['rumbo-mi-camino-v1'],
 'rumbo:preparation-saved':['rumbo-preparacion-v1'],
 'rumbo:study-updated':['rumbo-replica-v1'],
 'rumbo:replica-saved':['rumbo-replica-v1'],
 'rumbo:observatory-saved':['rumbo-observatorio-encrypted-v1'],
 'rumbo:private-draft-saved':['rumbo-mi-espacio-draft-v1']
});
// Preserve assistant non-task data separately from record-level task revisions.
export const ASSISTANT_METADATA_KEY='rumbo-assistant-metadata-v1';
export function assistantMetadata(raw){
 const value=JSON.parse(raw);
 if(!value||value.version!==1||!Array.isArray(value.items)||!Array.isArray(value.sessions))throw Error('Invalid assistant state');
 const {items,privateTaskSync,privateSessionSync,...metadata}=value;
 return JSON.stringify(metadata);
}
export const MODULE_KEYS=Object.freeze([...new Set(Object.values(MODULE_EVENTS).flat())]);
// Immutable content-addressed preservation, not a mutable remote authority.
// Exact raw source is retained in bounded fragments, including layout/order and unknown fields.
export async function planModuleArchive({key,raw,deviceId,crypto=globalThis.crypto}){
 if(!(MODULE_KEYS.includes(key)||key===ASSISTANT_METADATA_KEY)||typeof raw!=='string'||!/^[a-f0-9]{64}$/.test(deviceId))throw Error('Invalid archive input');
 if(enc.encode(raw).length>6*1024*1024)throw Error('Source exceeds archive limit');
 if(key===ASSISTANT_METADATA_KEY){
  const value=JSON.parse(raw);
  if(!value||value.version!==1||!Array.isArray(value.sessions)||Object.hasOwn(value,'items')||Object.hasOwn(value,'privateTaskSync'))throw Error('Invalid assistant metadata');
  const ids=new Set();
  for(const row of value.sessions){if(!row||typeof row.id!=='string'||!row.id||ids.has(row.id))throw Error('Invalid session identity');ids.add(row.id);}
 }else if(key==='rumbo-observatorio-encrypted-v1'||key==='rumbo-mi-espacio-draft-v1'){
  const [a]=await capturePrivateBlobs({getItem:k=>k===key?raw:null},crypto);
  if(await restorePrivateBlob(a,crypto)!==raw)throw Error('Private archive verification failed');
 }else{
  const p=await projectLegacyRecords({getItem:k=>k===key?raw:null},crypto);
  if(canonical(reconstructLegacyRecords(p)[key])!==canonical(JSON.parse(raw)))throw Error('Projection mismatch');
 }
 const digest=await hash(raw,crypto),bytes=enc.encode(raw);
 const archiveId=await hash(JSON.stringify([key,digest]),crypto);
 const parts=[];
 for(let offset=0;offset<bytes.length;offset+=36000){
  const data=btoa(String.fromCharCode(...bytes.subarray(offset,offset+36000)));
  parts.push(data);
 }
 const revisions=[];
 for(const [index,data] of parts.entries()){
  const recordId='module-archive:'+await hash(JSON.stringify([archiveId,index]),crypto);
  const revision=createRevision({recordId,revisionId:'archive:'+await hash(JSON.stringify([recordId,deviceId]),crypto),deviceId,at:'1970-01-01T00:00:00Z',value:{key,archiveId,digest,index,total:parts.length,bytes:bytes.length,data}});
  if(enc.encode(JSON.stringify(revision)).length+28>65536)throw Error('Envelope too large');
  revisions.push(revision);
 }
 return {key,archiveId,digest,revisions};
}
export async function recoverModuleArchive(revisions,crypto=globalThis.crypto){
 if(!Array.isArray(revisions)||!revisions.length)throw Error('Missing archive');
 const first=revisions[0].value;
 if(!first||!(MODULE_KEYS.includes(first.key)||first.key===ASSISTANT_METADATA_KEY)||!Number.isSafeInteger(first.bytes)||first.bytes<1||first.bytes>6*1024*1024||first.total!==Math.ceil(first.bytes/36000))throw Error('Invalid archive metadata');
 const archiveId=await hash(JSON.stringify([first.key,first.digest]),crypto);
 if(archiveId!==first.archiveId)throw Error('Invalid archive identity');
 const parts=new Map();
 for(const r of revisions){
  const v=r.value;
  if(r.deleted||!v||['key','archiveId','digest','total','bytes'].some(k=>v[k]!==first[k])||!Number.isInteger(v.index)||v.index<0||v.index>=first.total||typeof v.data!=='string'||v.data.length>48000)throw Error('Invalid fragment');
  if(r.recordId!=='module-archive:'+await hash(JSON.stringify([archiveId,v.index]),crypto))throw Error('Invalid fragment identity');
  if(parts.has(v.index)&&parts.get(v.index)!==v.data)throw Error('Conflicting fragment');
  parts.set(v.index,v.data);
 }
 if(parts.size!==first.total)throw Error('Incomplete archive');
 const bytes=new Uint8Array(first.bytes);let offset=0;
 for(let i=0;i<first.total;i++){
  const part=Uint8Array.from(atob(parts.get(i)),c=>c.charCodeAt(0));
  if(part.length!==Math.min(36000,bytes.length-offset))throw Error('Invalid fragment length');
  bytes.set(part,offset);offset+=part.length;
 }
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 if(await hash(raw,crypto)!==first.digest)throw Error('Archive digest mismatch');
 return {key:first.key,raw};
}
export function attachModuleArchive({win,storage,session,deviceId,legacySession,exclude=[],captureAssistantMetadata=false,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(keys=MODULE_KEYS){
  const frozen=keys.filter(k=>!exclude.includes(k)||captureAssistantMetadata&&k==='rumbo-asistente-v1').map(k=>[k,storage.getItem(k)]);
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return report({state:'pending',reason:'locked'});
   let queued=0,blocked=0;
   for(const [key,raw] of frozen){
    if(raw===null)continue;
    try{
     const metadata=captureAssistantMetadata&&key==='rumbo-asistente-v1';
     const archiveRaw=metadata?assistantMetadata(raw):raw;
     const plan=await planModuleArchive({key:metadata?ASSISTANT_METADATA_KEY:key,raw:archiveRaw,deviceId,crypto:win.crypto??globalThis.crypto});
     if(await recoverModuleArchive(plan.revisions,win.crypto??globalThis.crypto).then(x=>x.raw)!==archiveRaw)throw Error('Archive mismatch');
     if(storage.getItem(key)!==raw){blocked++;continue;}
     for(const revision of plan.revisions){
      if(closed||!legacySession.available())throw Error('Session closed');
      await session.queue(revision);
     }
     queued++;
    }catch{blocked++;}
   }
   return report({state:blocked?'pending':'queued',queued,blocked});
  });
  return chain;
 }
 const listeners=Object.entries(MODULE_EVENTS).map(([event,keys])=>[event,()=>{void capture(keys);}]);
 for(const [event,listener] of listeners)win.addEventListener(event,listener);
 return {capture,ready:()=>chain,async close(){closed=true;for(const [event,listener] of listeners)win.removeEventListener(event,listener);await chain;}};
}
