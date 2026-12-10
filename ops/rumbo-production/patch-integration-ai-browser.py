#!/usr/bin/env python3
"""Wire explicit AI requests to the existing native sync lock in an isolated Pages candidate."""
from pathlib import Path
import sys
base=Path(sys.argv[1])
def once(s,old,new):
    if s.count(old)!=1:
        raise RuntimeError("Unexpected source anchor: "+old[:100])
    return s.replace(old,new,1)

p=base/"private-sync/native-sync-v88.js"
s=p.read_text()
a="    async readIntegration(kind) {\n      if (!["
i=s.index(a)
s=s[:i]+"""    async askAI(kind, payload, authorized, signal) {
      if (!["assistant", "voice"].includes(kind)) throw Error("Invalid AI route");
      if (!inflight) inflight = ensure().finally(() => { inflight = null; });
      const current = await inflight;
      if (signal.aborted || !authorized()) throw Error("Consulta cancelada antes de enviar");
      // Do not use the normal retrying fetcher for potentially billable requests.
      const res = await globalThis.fetch("https://rumbo-migracion-e5d05fd72361.jose-arial.workers.dev/private/ai/" + kind, {
        method: "POST",
        headers: { Authorization: "Bearer " + current.token, "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true, payload }),
        credentials: "omit", cache: "no-store", redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(40000)])
      });
      if (!res.ok) {
        if (res.status === 503) throw Error("Proveedor de IA no configurado o deshabilitado (503)");
        if (res.status === 429) throw Error("Limite de IA alcanzado (429)");
        throw Error("Servicio de IA HTTP " + res.status);
      }
      return res.json();
    },
"""+s[i:]
a="    async readIntegration(kind) {\n      assertOpen();"
s=once(s,a,"""    async askAI(kind, payload, authorized, signal) {
      assertOpen();
      return client.askAI(kind, payload, authorized, signal);
    },
"""+a)
a="  const refreshIntegrations = async () => {"
s=once(s,a,"""  // A single, volatile, explicitly requested AI job. Never persisted or retried.
  let aiJob = null;
  const finishAI = (job, error, value) => {
    if (aiJob !== job) return;
    aiJob = null;
    clearTimeout(job.timer);
    if (error) { job.controller.abort(); job.reject(error); }
    else job.resolve(value);
  };
  const cancelAI = () => {
    if (aiJob) finishAI(aiJob, Error("Consulta de IA cancelada"));
  };
  window.RumboModernAI = Object.freeze({
    available: integrationEnabled,
    ask(kind, payload, authorized) {
      return new Promise((resolve, reject) => {
        if (!integrationEnabled() || !["assistant", "voice"].includes(kind) ||
            typeof authorized !== "function" || !authorized())
          return reject(Error("Acceso moderno y consentimiento requeridos"));
        if (aiJob) return reject(Error("Ya hay una consulta de IA en curso"));
        const job = {kind, payload: structuredClone(payload), authorized, resolve, reject,
          controller: new AbortController(), started: false, timer: null};
        aiJob = job;
        job.timer = setTimeout(() => {
          if (!job.started) finishAI(job, Error("No se obtuvo turno de sincronizacion. No se envio la consulta"));
        }, 60000);
        try { requestCycle(); } catch (e) { finishAI(job, e); }
      });
    }
  });
  const refreshAI = async () => {
    const job = aiJob;
    if (!job || job.started) return;
    const authorized = () => aiJob === job && integrationEnabled() && job.authorized();
    try {
      if (!authorized() || !available()) throw Error("Acceso moderno no disponible");
      job.started = true;
      clearTimeout(job.timer);
      job.timer = setTimeout(() => finishAI(job, Error("Tiempo de consulta agotado; no se reintentara")), 55000);
      const value = await session.askAI(job.kind, job.payload, authorized, job.controller.signal);
      if (!authorized()) throw Error("Consulta cancelada");
      finishAI(job, null, value);
    } catch (e) { finishAI(job, e); }
  };
  stop.addEventListener("click", cancelAI);
  legacy?.subscribe(() => cancelAI());
  window.addEventListener("pagehide", cancelAI);
  window.addEventListener("storage", e => { if (e.key === READY) cancelAI(); });
"""+a)
a="          if (available()) await refreshIntegrations();"
s=once(s,a,"          if (available()) await refreshAI();\n"+a)
p.write_text(s)
print("Native session + one-shot AI queue: OK")

p=base/"chat-flotante.js"
s=p.read_text()
a="   if(!window.RumboSession?.available())return "
i=s.index(a,s.index(" async function reply("))
j=s.index("   if(typeof result.answer",i)
s=s[:i]+"""   const modern=window.RumboModernAI;
   if(!modern?.available())return {answer:'El acceso moderno no esta disponible. Puedes utilizar la ayuda local sin enviar datos.',provider:'Local'};
   const result=await modern.ask('assistant',{question,context:snapshot(),history:prior},()=>consent.checked);
"""+s[j:]
p.write_text(s)
print("Assistant interface: OK")

p=base/"voz-ia.js"
s=p.read_text()
s=once(s,"let token='',consent=false,voiceConsent=false,lastReply='',busy=false,recognizer=null,unsubscribeSession=null;","let consent=false,voiceConsent=false,lastReply='',busy=false,recognizer=null,mountId=0;")
a=" let endpoint="
# The deployed source has no leading space on this line.
lines=s.splitlines(keepends=True)
matches=[i for i,l in enumerate(lines) if l.strip().startswith("let endpoint=")]
assert len(matches)==1
del lines[matches[0]]
s="".join(lines)
s=once(s," unsubscribeSession?.();unsubscribeSession=null;"," const currentMount=++mountId; consent=false; voiceConsent=false;")
i=s.index(" const urlLabel=")
j=s.index(" const checkLabel=",i)
s=s[:i]+""" const connection=el('p','Se utiliza el acceso moderno de Rumbo. No se necesita introducir una contraseña adicional.');
"""+s[j:]
i=s.index(" panel.append(urlLabel,")
j=s.index(" box.prepend(panel);",i)
s=s[:i]+""" panel.append(connection,checkLabel,voiceLabel,button('Guardar consentimiento para esta sesión',()=>{
   consent=check.checked;voiceConsent=voiceCheck.checked;
   status.textContent='Consentimiento guardado. No se ha enviado ninguna consulta.';
 }),button('Desconectar IA y voz',()=>{
   consent=false;voiceConsent=false;check.checked=false;voiceCheck.checked=false;
   window.speechSynthesis?.cancel();if(recognizer)recognizer.abort();
   status.textContent='Desconectado. No se ha borrado ningún historial.';
 }),status);
"""+s[j:]
s=once(s,"if(!voiceConsent){","if(!voiceConsent||!voiceCheck.checked){")
s=once(s,"if(!endpoint||!token||!consent){","if(!window.RumboModernAI?.available()||!consent||!check.checked){")
i=s.index(" const res=await fetch(endpoint+'/chat'")
j=s.index("if(typeof result.evaluable",i)
s=s[:i]+""" const result=await window.RumboModernAI.ask('voice',
 {scenario:prompt,skill:skills[d.skill][0],criteria:skills[d.skill].slice(1),response:d.response,history:(d.aiConversation||[]).slice(-6).map(x=>({role:x.role,text:x.text.slice(0,3000)}))},
 ()=>currentMount===mountId&&consent&&check.checked);
 if(currentMount!==mountId||!consent||!check.checked)return;
 """+s[j:]
p.write_text(s)
print("Voice interface: OK")
