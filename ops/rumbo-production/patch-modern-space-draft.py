#!/usr/bin/env python3
"""Archive modern notes drafts through the existing encrypted session."""
from pathlib import Path
import sys
base,source=map(Path,sys.argv[1:3])
def once(s,a,b):
 if s.count(a)!=1: raise RuntimeError("Unexpected source: "+a[:100])
 return s.replace(a,b,1)
p=base/"private-sync/native-sync-v88.js"
s=p.read_text()
core=source.read_text().split("\n",1)[1].replace("export function ","function ")
assert "const spaceDraftPrefix=" not in s
s=core+"\n"+s
s=once(s,"  let draftChain=Promise.resolve();","""  let draftChain=Promise.resolve(),draftBackupTimer=null;
  let draftBackupState={state:"empty",raw:null};
  const getDraftBackup=()=>{
    if(!integrationEnabled())return "unavailable";
    if(draftBackupState.raw!==localStorage.getItem(draftStorage))return "pending";
    return draftBackupState.state;
  };
  const draftBackupRequest=()=>{
    clearTimeout(draftBackupTimer);
    draftBackupTimer=setTimeout(()=>{if(integrationEnabled())requestCycle();},8000);
  };""")
s=once(s,"    spaceState=null;spaceDraftKey=null;spaceDraftScope=null;","""    spaceState=null;spaceDraftKey=null;spaceDraftScope=null;
    clearTimeout(draftBackupTimer);draftBackupState={state:"unavailable",raw:null};""")
# Reuse the same local serialization chain and scope checks as the notes editor.
needle="  window.RumboModernSpace=Object.freeze({"
s=once(s,needle,"""  const captureSpaceDraft=()=>{
    const work=draftChain.catch(()=>{}).then(async()=>{
      const c=draftContext(),deviceId=x.identity.deviceId,raw=localStorage.getItem(draftStorage);
      let value=null;
      if(raw!==null){
        const row=JSON.parse(raw);
        if(row.version!==1||row.scope!==c.scope)throw Error("Borrador de otro acceso conservado");
        const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:Uint8Array.from(row.iv),additionalData:c.aad},c.key,Uint8Array.from(row.cipher));
        value=JSON.parse(new TextDecoder().decode(plain));
      }
      const before=await session.readWithQueued(),plan=planSpaceDraft({draft:value,revisions:before.revisions,deviceId});
      const unchanged=()=>available()&&spaceDraftScope===c.scope&&spaceDraftKey===c.key&&localStorage.getItem(draftStorage)===raw;
      if(!unchanged())throw Error("Borrador modificado; se conserva localmente");
      let captured=raw;
      if(plan.restore!==null){
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:c.aad},c.key,new TextEncoder().encode(JSON.stringify(plan.restore)));
        if(!unchanged())throw Error("Borrador local conservado");
        captured=JSON.stringify({version:1,scope:c.scope,iv:Array.from(iv),cipher:Array.from(new Uint8Array(cipher))});
        localStorage.setItem(draftStorage,captured);
      }
      if(plan.outgoing){
        if(!unchanged())throw Error("Borrador modificado; se conserva localmente");
        await session.queue(plan.outgoing);
      }
      return {raw:captured,head:plan.head,queued:!!plan.outgoing};
    });
    draftChain=work;return work;
  };
"""+needle)
s=once(s,"    status:()=>integrationEnabled()&&spaceState?structuredClone(spaceState):null,","""    status:()=>integrationEnabled()&&spaceState?structuredClone(spaceState):null,
    draftBackupStatus:getDraftBackup,""")
s=once(s,"""        localStorage.setItem(draftStorage,JSON.stringify({version:1,scope:c.scope,iv:Array.from(iv),cipher:Array.from(new Uint8Array(cipher))}));
      });
      draftChain=job;return job;""","""        localStorage.setItem(draftStorage,JSON.stringify({version:1,scope:c.scope,iv:Array.from(iv),cipher:Array.from(new Uint8Array(cipher))}));
        draftBackupRequest();
      });
      draftChain=job;return job;""")
s=once(s,"""      spaceDraftKey=x.key;spaceDraftScope=x.s.vault+":"+x.identity.deviceId;
      const before=await session.readWithQueued();""","""      spaceDraftKey=x.key;spaceDraftScope=x.s.vault+":"+x.identity.deviceId;
      let draftReport=null;
      try{draftReport=await captureSpaceDraft();}
      catch{draftBackupState={state:"protected",raw:localStorage.getItem(draftStorage)};}
      const before=await session.readWithQueued();""")
s=once(s,"""        await session.tick();
      }
      const confirmed=await session.read(),queued=await session.readWithQueued();
      if(!available())throw Error("Acceso interrumpido");
      const snap=spaceSnapshot""","""      }
      if(job||draftReport?.queued)await session.tick();
      const confirmed=await session.read(),queued=await session.readWithQueued();
      if(!available())throw Error("Acceso interrumpido");
      if(draftReport)draftBackupState={raw:draftReport.raw,state:!draftReport.head?"empty":confirmed.revisions.some(r=>r.revisionId===draftReport.head)?"confirmed":"pending"};
      const snap=spaceSnapshot""")
p.write_text(s)
# The recovery guards must recognize the same exact shape on every export and recovery route.
needle="function isExtra(r) {"
validator=core[core.index("function validSpaceDraft(d){"):core.index("const spaceDraftCanonical")]
guard="""function isExtra(r) {
  if(/^space-draft:[a-f0-9]{64}$/.test(r.recordId)){
"""+validator+"""
    return r.recordId==="space-draft:"+r.deviceId && !r.deleted &&
      r.parents.length<=1 && /^space-draft-rev:[a-f0-9-]{36}$/.test(r.revisionId) &&
      validSpaceDraft(r.value?.draft);
  }"""
files=[p for p in (base/"private-sync").glob("*.js") if needle in p.read_text()]
assert len(files)==12
for p in files:
 s=p.read_text()
 p.write_text(once(s,needle,guard))
p=base/"mi-espacio.js"
s=p.read_text()
s=once(s,"Borrador conservado cifrado en este navegador.","Borrador cifrado localmente; pendiente de copia remota.")
s=once(s,""" void restoreModernDraft();
 modernCount.textContent=""",""" void restoreModernDraft();
 const backup=api.draftBackupStatus?.();
 if(draftReady&&!modernWorking){
   if(backup==="confirmed")draftStatus.textContent="Borrador confirmado en la bóveda moderna.";
   else if(backup==="pending")draftStatus.textContent="Borrador cifrado localmente; pendiente de copia remota.";
   else if(backup==="protected")draftStatus.textContent="Borrador local conservado. Copia remota pendiente de resolver.";
   else if(backup==="empty")draftStatus.textContent="Sin borrador pendiente de copia.";
 }
 modernCount.textContent=""")
s=once(s,"""  draftReady=true;draftStatus.textContent='Borrador cifrado disponible en este dispositivo.';""","""  draftReady=true;draftStatus.textContent=modernAPI().draftBackupStatus?.()==='confirmed'?'Borrador confirmado en la bóveda moderna.':'Borrador cifrado disponible en este dispositivo.';""")
p.write_text(s)
print("Respaldo remoto de borradores y 12 validadores preparados")
