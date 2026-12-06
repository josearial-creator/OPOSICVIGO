import {createRevision,inspectRevisions} from './record-revisions.mjs';
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const same=(a,b)=>canonical(a)===canonical(b);
const hash=async(v,crypto)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(v)))),b=>b.toString(16).padStart(2,'0')).join('');
const prefix='assistant-session:';
const valid=s=>s&&typeof s.id==='string'&&s.id.length>0&&typeof s.title==='string'&&s.title.length>0&&s.title.length<=120&&['Trabajo y empleo','Estudio y oposiciones','Familia','Salud y ejercicio','Hogar y gestiones','Proyectos personales','Descanso'].includes(s.area)&&typeof s.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.date)&&Number.isFinite(Date.parse(s.date+'T12:00:00'))&&Number.isInteger(s.seconds)&&s.seconds>=60&&s.seconds<=86400&&['temporizador','manual'].includes(s.source);
export async function planSessionReconciliation({sessions,revisions,checkpoint,deviceId,vaultId,crypto=globalThis.crypto}){
 if(!Array.isArray(sessions)||sessions.length>15000||!sessions.every(valid)||new Set(sessions.map(s=>s.id)).size!==sessions.length)throw Error('Invalid sessions');
 const scope=vaultId+':'+deviceId,local=new Map(),groups=new Map(),baseline=new Map(),outgoing=[],conflicts=[],changes=new Map();
 const recordId=async id=>prefix+await hash(id,crypto);
 for(const s of sessions)local.set(await recordId(s.id),s);
 for(const r of revisions){
  if(!r.recordId.startsWith(prefix))continue;
  if(!r.deleted&&(!valid(r.value?.session)||await recordId(r.value.session.id)!==r.recordId))throw Error('Invalid session identity');
  if(!groups.has(r.recordId))groups.set(r.recordId,[]);
  groups.get(r.recordId).push(r);
 }
 if(checkpoint?.scope===scope){
  if(!Array.isArray(checkpoint.heads))throw Error('Invalid checkpoint');
  for(const h of checkpoint.heads){
   const r=groups.get(h.recordId)?.find(r=>r.revisionId===h.revisionId);
   if(!r||baseline.has(h.recordId))throw Error('Missing or duplicate checkpoint');
   baseline.set(h.recordId,r);
  }
 }
 for(const id of new Set([...local.keys(),...groups.keys(),...baseline.keys()])){
  const current=local.get(id),base=baseline.get(id),rows=groups.get(id)||[],graph=inspectRevisions(id,rows),head=graph.heads[0];
  const previous=base?.deleted?undefined:base?.value?.session,target=head?.deleted?undefined:head?.value?.session;
  if(['conflict','incomplete'].includes(graph.state)){conflicts.push(id);continue;}
  if(head&&same(current,target)){baseline.set(id,head);continue;}
  if(!base&&head){
   // Never infer an initial deletion or resurrect an interrupted own write.
   if(current||(!head.deleted&&rows.some(r=>r.deviceId===deviceId))){conflicts.push(id);continue;}
   if(target)changes.set(id,target);
   baseline.set(id,head);continue;
  }
  if(base&&same(current,previous)){
   if(head){changes.set(id,target);baseline.set(id,head);}continue;
  }
  if(base?.deleted||base&&head?.revisionId!==base.revisionId){conflicts.push(id);continue;}
  if(!current&&!base)continue;
  const body={recordId:id,deviceId,parents:base?[base.revisionId]:[],at:'1970-01-01T00:00:00Z',...(current?{value:{session:current}}:{deleted:true})};
  const r=createRevision({...body,revisionId:'session:'+await hash(body,crypto)});
  if(new TextEncoder().encode(JSON.stringify(r)).length+28>65536)throw Error('Session exceeds relay limit');
  outgoing.push(r);baseline.set(id,r);
 }
 const result=[];
 for(const [id,s] of local){const next=changes.has(id)?changes.get(id):s;if(next)result.push(structuredClone(next));}
 for(const [id,s] of changes)if(s&&!local.has(id))result.push(structuredClone(s));
 if(result.length>15000||new Set(result.map(s=>s.id)).size!==result.length)throw Error('Session limit or duplicate');
 return {sessions:result,outgoing,conflicts,checkpoint:{scope,heads:[...baseline].map(([recordId,r])=>({recordId,revisionId:r.revisionId})).sort((a,b)=>a.recordId.localeCompare(b.recordId))}};
}
