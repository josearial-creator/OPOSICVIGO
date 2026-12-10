#!/usr/bin/env python3
"""Stage private notes migration and the modern notes panel; never delete legacy notes."""
from pathlib import Path
import sys
base,source=map(Path,sys.argv[1:3])
def once(s,a,b):
 if s.count(a)!=1: raise RuntimeError("Unexpected source: "+a[:100])
 return s.replace(a,b,1)
p=base/"private-sync/native-sync-v88.js"
s=p.read_text()
core=source.read_text().split("\n",1)[1].replace("export function ","function ")
assert "const spacePrefix=" not in s
s=core+"\n"+s
a="  const refreshIntegrations = async () => {"
s=once(s,a,"""  let spaceState=null,spaceJob=null,spaceDraftKey=null,spaceDraftScope=null;
  const spaceNotify=()=>window.dispatchEvent(new Event("rumbo:space-state"));
  const spaceClear=()=>{
    spaceState=null;spaceDraftKey=null;spaceDraftScope=null;
    if(spaceJob&&!spaceJob.started){clearTimeout(spaceJob.timer);spaceJob.reject(Error("Acceso interrumpido"));spaceJob=null;}
    spaceNotify();
  };
  const draftStorage="rumbo-modern-space-draft-v1";
  let draftChain=Promise.resolve();
  const draftContext=()=>{
    if(!integrationEnabled()||!spaceDraftKey||!spaceDraftScope)throw Error("Bóveda de borradores no disponible");
    return {key:spaceDraftKey,scope:spaceDraftScope,aad:new TextEncoder().encode(draftStorage+":"+spaceDraftScope)};
  };
  window.RumboModernSpace=Object.freeze({
    available:integrationEnabled,
    status:()=>integrationEnabled()&&spaceState?structuredClone(spaceState):null,
    request(){if(integrationEnabled())requestCycle();},
    change(action,data){
      return new Promise((resolve,reject)=>{
        if(!integrationEnabled()||spaceJob)return reject(Error("Acceso no disponible o guardado en curso"));
        const job={action,data:structuredClone(data),resolve,reject,started:false};
        spaceJob=job;
        job.timer=setTimeout(()=>{
          if(spaceJob===job&&!job.started){spaceJob=null;reject(Error("No se obtuvo turno; operación no enviada"));}
        },90000);
        try{requestCycle();}catch(e){clearTimeout(job.timer);spaceJob=null;reject(e);}
      });
    },
    readDraft(){
      return draftChain.catch(()=>{}).then(async()=>{
        const c=draftContext(),raw=localStorage.getItem(draftStorage);
        if(!raw)return null;
        const row=JSON.parse(raw);
        if(row.version!==1||row.scope!==c.scope)throw Error("Borrador de otro acceso: se conserva intacto");
        const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:Uint8Array.from(row.iv),additionalData:c.aad},c.key,Uint8Array.from(row.cipher));
        if(!integrationEnabled()||spaceDraftScope!==c.scope)throw Error("Acceso interrumpido");
        return JSON.parse(new TextDecoder().decode(plain));
      });
    },
    writeDraft(value){
      const c=draftContext();
      const raw=JSON.stringify(value);
      if(raw.length>22000)throw Error("Borrador demasiado largo");
      const job=draftChain.catch(()=>{}).then(async()=>{
        const existing=localStorage.getItem(draftStorage);
        if(existing&&JSON.parse(existing).scope!==c.scope)throw Error("Borrador anterior conservado");
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:c.aad},c.key,new TextEncoder().encode(raw));
        if(!integrationEnabled()||spaceDraftScope!==c.scope)throw Error("Acceso interrumpido");
        if(localStorage.getItem(draftStorage)!==existing)throw Error("El borrador cambió en otra pestaña");
        localStorage.setItem(draftStorage,JSON.stringify({version:1,scope:c.scope,iv:Array.from(iv),cipher:Array.from(new Uint8Array(cipher))}));
      });
      draftChain=job;return job;
    }
  });
  const refreshSpace=async()=>{
    if(!available())return;
    const job=spaceJob;
    if(job){job.started=true;clearTimeout(job.timer);}
    try{
      spaceDraftKey=x.key;spaceDraftScope=x.s.vault+":"+x.identity.deviceId;
      const before=await session.readWithQueued();
      let report=null;
      if(job){
        if(!available())throw Error("Acceso interrumpido");
        const args={...job.data,action:job.action,revisions:before.revisions,deviceId:x.identity.deviceId};
        if(job.action==="import"){
          const plan=planSpaceImport(args);
          for(const revision of plan.outgoing){
            if(!available())throw Error("Acceso interrumpido");
            await session.queue(revision);
          }
          report={imported:plan.outgoing.length,existing:plan.existing,conflicts:plan.conflicts.length};
        }else{
          const revision=planSpaceEdit(args);
          if(revision)await session.queue(revision);
        }
        await session.tick();
      }
      const confirmed=await session.read(),queued=await session.readWithQueued();
      if(!available())throw Error("Acceso interrumpido");
      const snap=spaceSnapshot(queued.revisions),ids=new Set(confirmed.revisions.map(r=>r.revisionId));
      spaceState={notes:snap.notes.map(r=>({...r,confirmed:ids.has(r.head)})),conflicts:snap.conflicts.length};
      spaceNotify();
      if(job)job.resolve(report??{queued:true});
    }catch(e){if(job)job.reject(e);else{spaceState=null;spaceNotify();}}
    finally{if(spaceJob===job)spaceJob=null;}
  };
  stop.addEventListener("click",spaceClear);
  legacy?.subscribe(spaceClear);
  window.addEventListener("pagehide",spaceClear);
  window.addEventListener("storage",e=>{if(e.key===READY)spaceClear();});
"""+a)
s=once(s,"          if (available()) await refreshABCD();","          if (available()) await refreshSpace();\n          if (available()) await refreshABCD();")
p.write_text(s)
# Preserve the original ABCD validator and add a separate exact schema for notes.
needle="function isExtra(r) {"
guard="""function isExtra(r) {
  if (/^space-note:[a-f0-9-]{36}$/.test(r.recordId)) {
    const id=r.recordId.slice(11);
    if(r.deleted)return r.parents.length===1 && /^space-delete:[a-f0-9-]{36}$/.test(r.revisionId);
    const n=r.value?.note;
    const root=r.parents.length===0 && (r.revisionId==="space-create:"+id || r.revisionId==="space-import:"+id+":"+r.deviceId);
    const edit=r.parents.length===1 && /^space-edit:[a-f0-9-]{36}$/.test(r.revisionId);
    return !!n && (root||edit) && n.id===id &&
      typeof n.text==="string" && n.text.trim().length>0 && n.text.length<=10000 &&
      (n.mood===null || ["bien","regular","mal"].includes(n.mood)) &&
      typeof n.createdAt==="string" && typeof n.updatedAt==="string" &&
      Number.isFinite(Date.parse(n.createdAt)) && Number.isFinite(Date.parse(n.updatedAt)) &&
      Date.parse(n.updatedAt)>=Date.parse(n.createdAt);
  }"""
files=[p for p in (base/"private-sync").glob("*.js") if needle in p.read_text()]
assert len(files)==12
for p in files:
 s=p.read_text();assert "if (/^space-note:" not in s
 p.write_text(once(s,needle,guard))
print("Motor Mi espacio y 12 validadores preparados")
