import {planImmutableRecords} from './production-history-bridge.mjs';
const prefix='rumbo-practicas-v1/event/';
export function validPractice(v){
 return !!v&&v.version===1&&typeof v.id==='string'&&/^[a-f0-9-]{36}$/.test(v.id)&&['pause10','steps5','focus25','return'].includes(v.kind)&&typeof v.at==='string'&&Number.isFinite(Date.parse(v.at))&&(v.kind!=='pause10'||v.seconds===10)&&(v.kind!=='focus25'||v.seconds===1500&&typeof v.task==='string'&&v.task.length<=120)&&(v.kind!=='return'||typeof v.note==='string'&&v.note.length<=300);
}
export function readPractice(storage){
 const entries=[];
 for(let i=0;i<storage.length;i++){
  const k=storage.key(i);if(!k?.startsWith(prefix))continue;
  const v=JSON.parse(storage.getItem(k));
  if(!validPractice(v)||v.id!==k.slice(prefix.length))throw Error('Invalid practice source');
  entries.push(v);
 }
 return entries.sort((a,b)=>a.id.localeCompare(b.id));
}
export function planPractice(args){return planImmutableRecords({...args,valid:validPractice,prefix:'practice-event:',revisionPrefix:'practice:',limit:10000});}
export function attachPracticeBridge({win,storage,session,deviceId,legacySession,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  chain=chain.catch(()=>{}).then(async()=>{
   if(closed||!legacySession.available())return report({state:'pending',reason:'locked'});
   const api=win.RumboPracticeSync;if(!api?.receive)return {state:'unavailable'};
   const entries=readPractice(storage),raw=JSON.stringify(entries);
   const {revisions}=await session.readWithQueued();
   const plan=await planPractice({entries,revisions,deviceId,crypto:win.crypto??globalThis.crypto});
   const available=()=>!closed&&legacySession.available()&&JSON.stringify(readPractice(storage))===raw;
   for(const r of plan.outgoing){if(!available())return report({state:'pending',reason:'practice-change'});await session.queue(r);}
   if(!available())return report({state:'pending',reason:'practice-change'});
   if(plan.incoming.length&&!api.receive(plan.incoming,available))return report({state:'pending',reason:'practice-receive'});
   return report(plan.conflicts.length?{state:'pending',reason:'practice-conflict',conflicts:plan.conflicts.length}:{state:'queued',queued:plan.outgoing.length});
  }).catch(()=>report({state:'pending',reason:'practice-capture'}));return chain;
 }
 const saved=()=>{void capture();};win.addEventListener('rumbo:practice-saved',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:practice-saved',saved);await chain;}};
}
