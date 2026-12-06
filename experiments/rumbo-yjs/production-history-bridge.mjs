import {createRevision,inspectRevisions} from './record-revisions.mjs';
const key='rumbo-historial-importado-v1',prefix='history-entry:';
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const hash=async(v,crypto)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(v)))),b=>b.toString(16).padStart(2,'0')).join('');
const valid=e=>e&&['reflection','situation','quick'].includes(e.kind)&&typeof e.id==='string'&&e.id.length>0&&e.id.length<=260&&typeof e.date==='string'&&typeof e.title==='string'&&e.payload&&typeof e.payload==='object'&&!Array.isArray(e.payload);
export async function planImmutableRecords({entries,revisions,deviceId,crypto=globalThis.crypto,valid,prefix,revisionPrefix,limit}){
 if(!Array.isArray(entries)||entries.length>limit||!entries.every(valid)||new Set(entries.map(e=>e.id)).size!==entries.length)throw Error('Invalid history');
 const local=new Map(),groups=new Map(),outgoing=[],incoming=[],conflicts=[];
 const recordId=async id=>prefix+await hash(id,crypto);
 for(const e of entries)local.set(await recordId(e.id),e);
 for(const r of revisions){
  if(!r.recordId.startsWith(prefix))continue;
  if(!r.deleted&&(!valid(r.value?.entry)||await recordId(r.value.entry.id)!==r.recordId))throw Error('Invalid history identity');
  if(!groups.has(r.recordId))groups.set(r.recordId,[]);
  groups.get(r.recordId).push(r);
 }
 for(const id of new Set([...local.keys(),...groups.keys()])){
  const entry=local.get(id),rows=groups.get(id)||[];
  const graph=inspectRevisions(id,rows);
  // History is append-only. Multiple identical roots from different devices
  // are harmless; any differing value, deletion or descendant is a conflict.
  if(rows.some(r=>r.deleted||r.parents.length)||graph.state==='incomplete'||new Set(rows.map(r=>canonical(r.value.entry))).size>1){conflicts.push(id);continue;}
  const remote=rows[0]?.value.entry;
  if(entry&&remote&&canonical(entry)!==canonical(remote)){conflicts.push(id);continue;}
  if(!entry&&remote){incoming.push(remote);continue;}
  if(entry&&!remote){
   const body={recordId:id,deviceId,at:'1970-01-01T00:00:00Z',value:{entry}};
   const revision=createRevision({...body,revisionId:revisionPrefix+await hash(body,crypto)});
   if(new TextEncoder().encode(JSON.stringify(revision)).length+28>65536){conflicts.push(id);continue;}
   outgoing.push(revision);
  }
 }
 if(entries.length+incoming.length>limit)throw Error('History limit');
 return {outgoing,incoming,conflicts};
}
export function planHistory(args){return planImmutableRecords({...args,valid,prefix,revisionPrefix:'history:',limit:5000});}
export function attachHistoryBridge({win,storage,session,deviceId,legacySession,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return report({state:'pending',reason:'locked'});
   const vault=win.RumboHistoryVault;if(!vault?.mergeStore)return {state:'unavailable'};
   const raw=storage.getItem(key),state=raw===null?{version:1,entries:[]}:JSON.parse(raw);
   if(!vault.validStore(state))throw Error('Invalid local history');
   const {revisions}=await session.readWithQueued();
   const plan=await planHistory({entries:state.entries,revisions,deviceId,crypto:win.crypto??globalThis.crypto});
   const available=()=>!closed&&legacySession.available()&&storage.getItem(key)===raw;
   for(const r of plan.outgoing){if(!available())return report({state:'pending',reason:'history-change'});await session.queue(r);}
   if(!available())return report({state:'pending',reason:'history-change'});
   if(plan.incoming.length)await vault.mergeStore({version:1,entries:plan.incoming});
   return report(plan.conflicts.length?{state:'pending',reason:'history-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length});
  }).catch(()=>report({state:'pending',reason:'history-capture'}));return chain;
 }
 const saved=()=>{void capture();};
 win.addEventListener('rumbo:historial-actualizado',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:historial-actualizado',saved);await chain;}};
}
