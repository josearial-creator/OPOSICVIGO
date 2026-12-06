import {queueTaskCapture} from './production-task-capture.mjs';
const key='rumbo-asistente-v1';
// Explicit local-only attachment. Never changes the original task store.
export function attachTaskBridge({win,storage,session,deviceId,legacySession,onStatus=()=>{}}){
 let chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}return s;};
 function capture(){
  if(closed||!legacySession.available())return Promise.resolve(report({state:'pending',reason:'locked'}));
  const raw=storage.getItem(key);
  if(raw===null)return Promise.resolve(report({state:'empty'}));
  chain=chain.catch(()=>{}).then(async()=>{
   if(!legacySession.available())return report({state:'pending',reason:'locked'});
   try{return report(await queueTaskCapture({raw,deviceId,session}));}
   catch{return report({state:'pending',reason:'capture'});}
  });
  return chain;
 }
 const saved=()=>{void capture();};
 win.addEventListener('rumbo:assistant-changed',saved);
 return {capture,ready:()=>chain,async close(){closed=true;win.removeEventListener('rumbo:assistant-changed',saved);await chain;}};
}
