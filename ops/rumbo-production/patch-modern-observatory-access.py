#!/usr/bin/env python3
"""Open Observatory with the linked modern vault, preserving legacy encrypted storage."""
from pathlib import Path
import sys
base,source=map(Path,sys.argv[1:3])
def once(s,a,b):
 if s.count(a)!=1: raise RuntimeError("Unexpected source: "+a[:100])
 return s.replace(a,b,1)
p=base/"private-sync/native-sync-v88.js"
s=p.read_text()
assert "const obsLocalFormat=" not in s
core=source.read_text().replace("export async function ","async function ")
s=core+"\n"+s
needle="  window.RumboModernSpace=Object.freeze({"
s=once(s,needle,"""  window.RumboModernObservatory=Object.freeze({
    available:()=>integrationEnabled()&&!!spaceDraftKey&&!!spaceDraftScope,
    async seal(state){
      const c=draftContext();
      const raw=await sealModernObservatory({key:c.key,scope:c.scope,state});
      if(!integrationEnabled()||spaceDraftKey!==c.key||spaceDraftScope!==c.scope)throw Error("Acceso interrumpido");
      return raw;
    },
    async open(raw){
      const c=draftContext();
      const state=await openModernObservatory({key:c.key,scope:c.scope,raw});
      if(!integrationEnabled()||spaceDraftKey!==c.key||spaceDraftScope!==c.scope)throw Error("Acceso interrumpido");
      return state;
    },
    request(){if(integrationEnabled())requestCycle();}
  });
"""+needle)
p.write_text(s)
p=base/"observatorio-personal.js"
s=p.read_text()
s=once(s,"const STORAGE='rumbo-observatorio-encrypted-v1';","""const LEGACY_STORAGE='rumbo-observatorio-encrypted-v1',MODERN_STORAGE='rumbo-observatorio-modern-v1';
let STORAGE=LEGACY_STORAGE;
const modernObs=()=>window.RumboModernObservatory;
const isModern=()=>STORAGE===MODERN_STORAGE;
const modernAvailable=()=>!!modernObs()?.available();""")
s=once(s,""" const iv=crypto.getRandomValues(new Uint8Array(12));
 const crypt=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,en.encode(JSON.stringify(next))));
 if(locked||key!==activeKey||records!==previous||localStorage.getItem(STORAGE)!==expected||!stillValid())throw Error('La bóveda cambió durante el guardado; vuelve a intentarlo.');
 const raw=JSON.stringify({version:1,salt:to64(salt),iv:to64(iv),cipher:to64(crypt)});
 localStorage.setItem(STORAGE,raw);savedCipher=raw;""",""" const storageKey=STORAGE;
 let raw;
 if(isModern()){
  if(!modernAvailable())throw Error('Acceso moderno cerrado');
  raw=await modernObs().seal(next);
 }else{
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const crypt=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,en.encode(JSON.stringify(next))));
  raw=JSON.stringify({version:1,salt:to64(salt),iv:to64(iv),cipher:to64(crypt)});
 }
 if(locked||key!==activeKey||records!==previous||STORAGE!==storageKey||localStorage.getItem(storageKey)!==expected||!stillValid()||(isModern()&&!modernAvailable()))throw Error('La bóveda cambió durante el guardado; vuelve a intentarlo.');
 localStorage.setItem(storageKey,raw);savedCipher=raw;""")
s=once(s,""" sessionEpoch++;
 toggle(true);
 // Invalidar primero""",""" sessionEpoch++;
 if(isModern()){toggle(true);say('Observatorio cerrado. Puedes abrirlo con el acceso moderno.');updateModernButtons();return true;}
 toggle(true);
 // Invalidar primero""")
s=once(s,"read:()=>!locked&&key&&savedCipher!==null","read:()=>!locked&&key&&(!isModern()||modernAvailable())&&savedCipher!==null")
s=once(s,"matches:raw=>!locked&&!!key&&savedCipher===raw","matches:raw=>!locked&&!!key&&(!isModern()||modernAvailable())&&savedCipher===raw")
s=once(s,""" if(event.key===DEVICE_MARK||event.key===null){
  sessionEpoch++;toggle(true);""",""" if(isModern()&&(event.key===MODERN_STORAGE||event.key===null)){
  sessionEpoch++;toggle(true);say('Contenedor moderno modificado en otra pestaña. Vuelve a abrirlo.');updateModernButtons();return;
 }
 if(!isModern()&&(event.key===DEVICE_MARK||event.key===null)){
  sessionEpoch++;toggle(true);""")
s=once(s,"async function unlock(){\n if(opening)return;","async function unlock(){\n if(opening||!locked)return;\n STORAGE=LEGACY_STORAGE;")
s=once(s,"""  say('Bóveda abierta en este dispositivo recordado.');""","""  say('Bóveda abierta en este dispositivo recordado.');
  updateModernButtons();""")
s=once(s,""" finally{opening=false;$('obs-open').disabled=false;}
}
function classify""",""" finally{opening=false;$('obs-open').disabled=false;updateModernButtons();}
}
function classify""")
# Append controls after old UI is initialized.
assert s.rstrip().endswith("})();")
ui=r"""
const modernOpenButton=node('button','button primary','Abrir con acceso moderno');
modernOpenButton.type='button';
$('obs-locked').prepend(modernOpenButton);
const modernConvertButton=node('button','button primary','Unificar acceso con Rumbo');
modernConvertButton.type='button';
$('obs-lock').before(modernConvertButton);
const modernInfo=node('p','assistant-muted','');
modernOpenButton.after(modernInfo);
function updateModernButtons(){
 const ready=modernAvailable(),hasModern=localStorage.getItem(MODERN_STORAGE)!==null,hasLegacy=localStorage.getItem(LEGACY_STORAGE)!==null;
 modernOpenButton.disabled=!ready||opening;
 modernOpenButton.hidden=!locked;
 modernConvertButton.hidden=locked||isModern();
 modernConvertButton.disabled=!ready||opening||historyBusy;
 modernInfo.textContent=!ready?'Esperando al acceso moderno de Rumbo.':hasModern?'Contenedor moderno disponible.':hasLegacy?'Para conservar tus datos anteriores, abre primero la bóveda anterior y pulsa Unificar acceso con Rumbo.':'Puedes abrir con la bóveda moderna sin otra contraseña.';
 if(!locked&&isModern())$('obs-backup').textContent='Exportar contenedor moderno cifrado';
 else $('obs-backup').textContent='Exportar copia cifrada';
}
async function activateModern(convert=false){
 if(opening||!modernAvailable())return;
 const initialStorage=STORAGE,previous=records,previousRaw=savedCipher,epoch=sessionEpoch;
 const existing=localStorage.getItem(MODERN_STORAGE),legacyRaw=localStorage.getItem(LEGACY_STORAGE);
 if(convert){
  if(locked||isModern()||!key||!previousRaw||legacyRaw!==previousRaw)return say('Abre primero el contenedor anterior.');
  if(existing!==null)return say('Ya existe un contenedor moderno. Ciérralo y abre el acceso moderno; no se sobrescribirá.');
  if(!confirm('¿Conservar una copia cifrada de tus registros en la bóveda moderna? No se eliminará el contenedor anterior.'))return;
 }else if(!locked)return;
 else if(existing===null&&legacyRaw!==null)return say('Abre primero el archivo anterior y pulsa Unificar acceso con Rumbo.');
 opening=true;updateModernButtons();
 try{
  let next,raw;
  if(existing!==null){
   raw=existing;next=await modernObs().open(raw);
   if(!valid(next))throw Error('Contenedor moderno no válido');
  }else{
   next=convert?structuredClone(previous):empty();
   if(!valid(next))throw Error('Registros no válidos');
   raw=await modernObs().seal(next);
   if(JSON.stringify(await modernObs().open(raw))!==JSON.stringify(next))throw Error('Verificación del nuevo contenedor fallida');
  }
  if(epoch!==sessionEpoch||!modernAvailable()||STORAGE!==initialStorage||localStorage.getItem(MODERN_STORAGE)!==existing||localStorage.getItem(LEGACY_STORAGE)!==legacyRaw||(convert&&(locked||records!==previous||savedCipher!==previousRaw)))throw Error('El origen cambió; no se sobrescribe');
  if(existing===null)localStorage.setItem(MODERN_STORAGE,raw);
  if(localStorage.getItem(MODERN_STORAGE)!==raw)throw Error('No se confirmó la copia cifrada');
  // Original password-derived key and encrypted bytes are never rewritten.
  STORAGE=MODERN_STORAGE;savedCipher=raw;key=Object.freeze({modern:true});salt=null;records=next;
  toggle(false);$('obs-password').value='';document.activeElement?.blur();render();
  window.dispatchEvent(new Event('rumbo:observatory-opened'));modernObs().request();
  say('Observatorio abierto con el acceso moderno. El contenedor anterior permanece intacto.');
 }catch(e){say('No se pudo abrir el acceso moderno: '+e.message+'. Los registros originales se conservan.');}
 finally{opening=false;updateModernButtons();}
}
modernOpenButton.onclick=()=>void activateModern(false);
modernConvertButton.onclick=()=>void activateModern(true);
window.addEventListener('rumbo:space-state',()=>{
 if(!modernAvailable()&&isModern()&&!locked){sessionEpoch++;toggle(true);say('Acceso moderno cerrado. Datos cifrados conservados.');}
 updateModernButtons();
});
window.addEventListener('rumbo:route-changed',updateModernButtons);
window.addEventListener('rumbo:observatory-opened',updateModernButtons);
window.addEventListener('pagehide',()=>{if(isModern()&&!locked){sessionEpoch++;toggle(true);}});
updateModernButtons();
"""
# Old startup invokes restoreDevice immediately; if modern exists, do not reopen old silently.
s=once(s,"toggle(true);\nvoid restoreDevice();\n})();","toggle(true);\n"+ui+"\nif(localStorage.getItem(MODERN_STORAGE)===null)void restoreDevice();\n})();")
s=once(s,"setTimeout(()=>URL.revokeObjectURL(link.href),5000);say('Copia cifrada preparada. Conserva la contraseña por separado.');","setTimeout(()=>URL.revokeObjectURL(link.href),5000);say(isModern()?'Contenedor moderno cifrado exportado; requiere el acceso vinculado.':'Copia cifrada preparada. Conserva la contraseña por separado.');")
s=once(s,"Contraseña propia de al menos 12 caracteres, cifrado AES-GCM y PBKDF2. Sin sincronización entre dispositivos. Conserva la contraseña y una copia cifrada. Borrar el almacenamiento del navegador puede eliminar también los registros.","Acceso anterior: contraseña propia y cifrado AES-GCM/PBKDF2. El acceso moderno usa la bóveda vinculada; los registros se reconcilian cuando está abierto. Conserva el contenedor anterior y su contraseña.")
p.write_text(s)
print("Observatorio: acceso moderno preparado, archivo anterior conservado")
