#!/usr/bin/env python3
"""Prepare a private browser candidate; no deployment or changes to the original."""
from pathlib import Path
import sys
base=Path(sys.argv[1])
def once(s,old,new):
    if s.count(old)!=1: raise RuntimeError("Unexpected source anchor: "+old[:100])
    return s.replace(old,new,1)
p=base/"private-sync/native-sync-v88.js"
s=p.read_text()
a="    async pull(after = 0) {"
s=once(s,a,"""    async readIntegration(kind) {
      if (!["calendar", "anytype"].includes(kind)) throw Error("Invalid integration");
      return authenticated("/private/integrations/" + kind, "GET", undefined);
    },
"""+a)
a="    async readWithQueued() {"
s=once(s,a,"""    async readIntegration(kind) {
      assertOpen();
      return client.readIntegration(kind);
    },
"""+a)
a="  const visible = () => {"
s=once(s,a,"""  // Reuse the authenticated client inside the existing lock/cycle.
  const integrationState = new Map(), integrationDue = new Map();
  const integrationKinds = ["calendar", "anytype"];
  const integrationEnabled = () => !paused && !legacy?.available() && !!localStorage.getItem(READY);
  const integrationNotify = () => window.dispatchEvent(new Event("rumbo:integrations-state"));
  const integrationClear = () => { integrationState.clear(); integrationDue.clear(); integrationNotify(); };
  window.RumboModernIntegrations = Object.freeze({
    available: integrationEnabled,
    get(kind) {
      if (!integrationEnabled() || !integrationKinds.includes(kind)) return null;
      const item = integrationState.get(kind);
      return item ? structuredClone(item) : null;
    },
    request(kind) {
      if (!integrationEnabled() || !integrationKinds.includes(kind)) return;
      integrationDue.delete(kind);
      requestCycle();
    }
  });
  const refreshIntegrations = async () => {
    for (const kind of integrationKinds) {
      if (!available()) return;
      if ((integrationDue.get(kind) || 0) > Date.now()) continue;
      integrationDue.set(kind, Date.now() + 300000);
      try {
        const value = await session.readIntegration(kind);
        if (!available()) return;
        if (!Array.isArray(value?.[kind === "calendar" ? "events" : "tareas"])) throw Error("Invalid integration");
        integrationState.set(kind, {value, at: Date.now()});
      } catch {
        if (!available()) return;
        integrationState.set(kind, {error: true, at: Date.now()});
      }
      integrationNotify();
    }
  };
  stop.addEventListener("click", integrationClear);
  legacy?.subscribe(() => integrationClear());
  window.addEventListener("pagehide", integrationClear);
  window.addEventListener("storage", e => { if (e.key === READY) integrationClear(); });
  integrationNotify();
"""+a)
a="          await cycle();\n        } finally {\n          await closeCycle();"
s=once(s,a,"          await cycle();\n          if (available()) await refreshIntegrations();\n        } finally {\n          await closeCycle();")
p.write_text(s)
print("Shared authenticated client: OK")
p=base/"agenda-semanal.js"
s=p.read_text()
a="async function refresh(){"
s=once(s,a,"""function renderModern(){
 const modern=window.RumboModernIntegrations;
 if(window.RumboSession?.available()||!modern?.available())return false;
 const item=modern.get('calendar');button.disabled=false;
 if(item?.value){snapshot=item.value;failure=false;lastRead=item.at;render();}
 else{snapshot=null;failure=!!item?.error;list.replaceChildren();status.textContent=failure?'No se pudo consultar la agenda mediante el acceso moderno.':'Pendiente de consulta en la siguiente sincronización.';}
 return true;
}
window.addEventListener('rumbo:integrations-state',()=>{if(!window.RumboSession?.available()&&!renderModern())void refresh();});
"""+a+"\n if(renderModern()){window.RumboModernIntegrations.request('calendar');return;}")
p.write_text(s)
print("Calendar interface: OK")
p=base/"anytype-tasks.js"
s=p.read_text()
a="async function refresh(){"
s=once(s,a,"""function renderModern(){
 const modern=window.RumboModernIntegrations;
 if(session.available()||!modern?.available())return false;
 const item=modern.get('anytype');button.disabled=false;filter.disabled=false;
 if(item?.value){data=item.value;render();}
 else{data=null;list.replaceChildren();status.textContent=item?.error?'No se pudieron consultar las tareas mediante el acceso moderno.':'Pendiente de consulta en la siguiente sincronización.';}
 return true;
}
window.addEventListener('rumbo:integrations-state',()=>{if(!session.available()&&!renderModern())void refresh();});
"""+a+"\n if(renderModern()){window.RumboModernIntegrations.request('anytype');return;}")
p.write_text(s)
print("Anytype interface: OK")
