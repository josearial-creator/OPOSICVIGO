import {legacyArchive} from './legacy-archive.mjs';
// Opt-in shadow capture. Never starts automatically in production.
// Captures successful saves, not keystrokes or unsaved form contents.
export function attachLegacySaveBridge({runtime,win,storage,onStatus=()=>{},delay=1500}){
 const archive=legacyArchive(runtime);
 const events=['rumbo:evolution-changed','rumbo:assistant-changed','rumbo:projects-updated','rumbo:organization-saved','rumbo:private-draft-saved','rumbo:routines-saved','rumbo:path-saved','rumbo:historial-actualizado','rumbo:observatory-saved','rumbo:preparation-saved','rumbo:study-updated','rumbo:replica-saved'];
 let timer=null,active=null,dirty=false,closed=false;
 const report=s=>{try{onStatus(s);}catch{}};
 function schedule(){
  if(closed)return;
  dirty=true;
  if(timer!==null||active)return;
  timer=win.setTimeout(()=>{timer=null;flush().catch(()=>{});},delay);
 }
 async function flush(){
  if(closed)throw Error('Bridge closed');
  if(timer!==null){win.clearTimeout(timer);timer=null;}
  if(active)return active;
  if(!dirty)return;
  dirty=false;
  active=(async()=>{
   try{await archive.capture(storage);report('local-archive-verified');}
   catch(e){dirty=true;report('local-archive-pending');throw e;}
  })();
  try{await active;}finally{active=null;if(dirty&&!closed)schedule();}
 }
 for(const event of events)win.addEventListener(event,schedule);
 return {flush,async close(){for(const event of events)win.removeEventListener(event,schedule);closed=true;if(timer!==null)win.clearTimeout(timer);if(active)await active;}};
}
