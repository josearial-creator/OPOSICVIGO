#!/usr/bin/env python3
"""Use the existing modern practice bridge; retain legacy import and all stored data."""
from pathlib import Path
import sys
base=Path(sys.argv[1])
def once(s,a,b):
    if s.count(a)!=1: raise RuntimeError("Unexpected source: "+a[:100])
    return s.replace(a,b,1)

p=base/"private-sync/native-sync-v88.js"
s=p.read_text()
a="  const refreshIntegrations = async () => {"
s=once(s,a,"""  let practiceStatus = null;
  const practiceNotify = () => window.dispatchEvent(new Event("rumbo:modern-practices"));
  const practiceReport = state => {
    practiceStatus = integrationEnabled() ? structuredClone(state) : null;
    practiceNotify();
  };
  window.RumboModernPractices = Object.freeze({
    available: integrationEnabled,
    status: () => integrationEnabled() && practiceStatus ? structuredClone(practiceStatus) : null,
    request() {
      if (!integrationEnabled()) return false;
      requestCycle();
      return true;
    }
  });
  const practiceClear = () => { practiceStatus = null; practiceNotify(); };
  stop.addEventListener("click", practiceClear);
  legacy?.subscribe(practiceClear);
  window.addEventListener("storage", e => { if (e.key === READY) practiceClear(); });
  practiceNotify();
"""+a)
s=once(s,", attachPracticeBridge, attachObservatoryBridge,",", (a) => attachPracticeBridge({ ...a, onStatus: practiceReport }), attachObservatoryBridge,")
p.write_text(s)

p=base/"practicas-sencillas.js"
s=p.read_text()
a="async function syncNow(){"
s=once(s,a,"""function renderModernPractice(){
 const modern=window.RumboModernPractices,active=!!modern?.available();
 const label=$('ps-login-label'),input=$('ps-password'),button=$('ps-sync'),lock=$('ps-lock');
 if(!label||!input||!button||!lock)return false;
 if(!active){
  label.hidden=!!window.RumboSession?.available();
  input.hidden=label.hidden;
  lock.hidden=false;
  button.textContent='Conectar y sincronizar';
  return false;
 }
 label.hidden=true;input.hidden=true;lock.hidden=true;
 button.textContent='Solicitar sincronización moderna';button.disabled=false;
 const state=modern.status();
 message('ps-sync-status',state?.state==='pending'?'Sincronización pendiente. Registros locales conservados.':state?.state==='queued'?'Prácticas reconciliadas con la bóveda moderna. Envío sujeto a confirmación del ciclo general.':'Acceso moderno disponible. Los registros se incorporan al ciclo automático.');
 return true;
}
window.addEventListener('rumbo:modern-practices',renderModernPractice);
window.addEventListener('rumbo:integrations-state',renderModernPractice);
"""+a+"\n if(renderModernPractice())return;")
a=" $('ps-sync').onclick=()=>{"
s=once(s,a,a+"\n  if(renderModernPractice()){window.RumboModernPractices.request();return;}")
a="  else{password='';input.value='';message('ps-sync-status','Sincronización privada desconectada.');}"
s=once(s,a,a+"\n  renderModernPractice();")
a=" refresh();tickFocus();\n}\nmount();"
s=once(s,a," refresh();tickFocus();renderModernPractice();\n}\nmount();")
# Keep the password recovery UI as fallback, without exposing it in modern mode.
a="La sincronización necesita que el backend privado /training esté publicado. La contraseña solo permanece en la memoria de esta pestaña y los datos se cifran antes de enviarse."
s=once(s,a,"La bóveda moderna sincroniza automáticamente las prácticas. El acceso anterior se conserva para recuperar registros antiguos cuando sea necesario.")
p.write_text(s)
print("Prácticas: acceso moderno integrado; archivo anterior conservado.")
