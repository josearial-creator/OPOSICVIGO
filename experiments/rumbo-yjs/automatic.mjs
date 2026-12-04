// Lifecycle scheduler, independent of transport. All timers/listeners are disposed on stop.
export function automaticSync({doc,client,win=window,document=win.document,onStatus=()=>{},interval=30000,debounce=800}){
 let timer=null,stopped=false,running=false,dirty=false;
 const visible=()=>!document.hidden&&win.navigator.onLine!==false;
 function schedule(delay=debounce){
  if(stopped)return;
  dirty=true;
  if(running||timer!==null||!visible())return;
  timer=win.setTimeout(()=>{timer=null;void flush();},delay);
 }
 async function flush(){
  if(stopped||running||!visible())return;
  running=true;dirty=false;
  try{onStatus('syncing');await client.sync();if(!stopped)onStatus('verified');}
  catch(e){if(!stopped)onStatus('pending',e);}
  finally{running=false;if(dirty&&!stopped)schedule();}
 }
 const changed=(_bytes,origin)=>{if(origin!=='remote')schedule();};
 const resume=()=>{if(visible())schedule(0);};
 const events=['online','focus','pageshow'];
 doc.on('update',changed);
 for(const event of events)win.addEventListener(event,resume);
 document.addEventListener('visibilitychange',resume);
 const periodic=win.setInterval(resume,interval);
 resume();
 return {stop(){stopped=true;if(timer!==null)win.clearTimeout(timer);win.clearInterval(periodic);doc.off('update',changed);for(const event of events)win.removeEventListener(event,resume);document.removeEventListener('visibilitychange',resume);}};
}
