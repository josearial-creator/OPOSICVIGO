#!/usr/bin/env python3
"""Stage modern ABCD over the existing encrypted session. Preserve legacy access."""
from pathlib import Path
import sys
base,source=map(Path,sys.argv[1:3])
p=base/"private-sync/native-sync-v88.js"
s=p.read_text()
def once(s,a,b):
 if s.count(a)!=1: raise RuntimeError("Unexpected source: "+a[:100])
 return s.replace(a,b,1)
core=source.read_text().split("\n",1)[1].replace("export function ","function ")
assert "function createRevision(" in s and "function inspectRevisions(" in s
assert "const abcdFields=" not in s
a="  const refreshIntegrations = async () => {"
s=once(s,a,"""  let abcdState=null,abcdJob=null;
  const abcdNotify=()=>window.dispatchEvent(new Event("rumbo:abcd-state"));
  const abcdClear=()=>{
    abcdState=null;
    if(abcdJob&&!abcdJob.started){clearTimeout(abcdJob.timer);abcdJob.reject(Error("Acceso interrumpido"));abcdJob=null;}
    abcdNotify();
  };
  window.RumboModernABCD=Object.freeze({
    available:integrationEnabled,
    status:()=>integrationEnabled()&&abcdState?structuredClone(abcdState):null,
    request(){if(integrationEnabled())requestCycle();},
    change(action,data){
      return new Promise((resolve,reject)=>{
        if(!integrationEnabled()||abcdJob)return reject(Error("Acceso no disponible o guardado en curso"));
        const job={action,data:structuredClone(data),resolve,reject,started:false};
        abcdJob=job;
        job.timer=setTimeout(()=>{
          if(abcdJob===job&&!job.started){abcdJob=null;reject(Error("No se obtuvo turno; registro no enviado"));}
        },60000);
        try{requestCycle();}catch(e){clearTimeout(job.timer);abcdJob=null;reject(e);}
      });
    }
  });
  const refreshABCD=async()=>{
    if(!available())return;
    const job=abcdJob;
    if(job){job.started=true;clearTimeout(job.timer);}
    try{
      const before=await session.readWithQueued();
      if(job){
        if(!available())throw Error("Acceso interrumpido");
        const revision=abcdOperation({...job.data,action:job.action,revisions:before.revisions,deviceId:x.identity.deviceId});
        if(revision)await session.queue(revision);
        await session.tick();
      }
      const confirmed=await session.read(),queued=await session.readWithQueued();
      if(!available())throw Error("Acceso interrumpido");
      const snap=abcdSnapshot(queued.revisions);
      const ids=new Set(confirmed.revisions.map(r=>r.revisionId));
      abcdState={entries:snap.entries.map(r=>({...r,confirmed:ids.has(r.head)})),conflicts:snap.conflicts.length};
      abcdNotify();
      if(job)job.resolve({queued:true});
    }catch(e){if(job)job.reject(e);else{abcdState=null;abcdNotify();}}
    finally{if(abcdJob===job)abcdJob=null;}
  };
  stop.addEventListener("click",abcdClear);
  legacy?.subscribe(abcdClear);
  window.addEventListener("pagehide",abcdClear);
  window.addEventListener("storage",e=>{if(e.key===READY)abcdClear();});
"""+a)
a="          if (available()) await refreshAI();"
s=once(s,a,"          if (available()) await refreshABCD();\n"+a)
# Functions are hoisted and constants must be initialized before any mount code.
s=core+"\n"+s
p.write_text(s)
print("Puente ABCD moderno preparado")
