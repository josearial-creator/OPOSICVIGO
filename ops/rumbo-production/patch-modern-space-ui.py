#!/usr/bin/env python3
"""Add modern notes UI while keeping the legacy recovery UI unchanged."""
from pathlib import Path
import sys
p=Path(sys.argv[1])/"mi-espacio.js"
s=p.read_text()
needle="const endpoint=endpointDefault;"
assert s.count(needle)==1
# Install at the end of the original IIFE, after all legacy controls are initialized.
assert s.rstrip().endswith("})();")
ui=r"""
// Modern notes: no plaintext persistence; original notes and original draft stay available.
const modernBox=document.createElement('section');
modernBox.className='esp-writing-card';modernBox.hidden=true;
modernBox.innerHTML='<h3>Mi espacio · acceso moderno</h3><p class="assistant-muted">Anotaciones cifradas en la bóveda de Rumbo. El archivo anterior permanece disponible para recuperar tus notas y borrador.</p><label for="esp-modern-text">Tu anotación</label><textarea id="esp-modern-text" rows="5" maxlength="10000" placeholder="Escribe como te salga."></textarea><div class="esp-actions"><button type="button" class="button primary" id="esp-modern-save">Guardar cifrado</button><button type="button" class="button secondary" id="esp-modern-new">Nueva anotación</button><button type="button" class="button secondary" id="esp-modern-refresh">Actualizar</button></div><p id="esp-modern-draft-status" class="assistant-muted"></p><p id="esp-modern-status" role="status" aria-live="polite"></p><h3>Anotaciones recientes</h3><p id="esp-modern-count"></p><div id="esp-modern-list"></div>';
const legacyBox=document.createElement('details');
legacyBox.innerHTML='<summary>Acceso anterior y recuperación de anotaciones</summary>';
const oldChildren=[...root.children].filter(x=>!x.classList.contains('esp-header'));
root.append(modernBox,legacyBox);for(const child of oldChildren)legacyBox.append(child);
const editor=$('esp-modern-text'),modernStatus=$('esp-modern-status'),draftStatus=$('esp-modern-draft-status');
const modernList=$('esp-modern-list'),modernCount=$('esp-modern-count');
let modernDirty=false,modernEditing=null,modernCreate=null,modernWorking=false,draftRead=false,draftReady=false,modernDraftTimer=null,importNotes=null,importRunning=false;
const modernAPI=()=>window.RumboModernSpace;
function modernLock(value){modernWorking=value;for(const e of modernBox.querySelectorAll('button,textarea'))e.disabled=value||(!draftReady&&e===editor);}
function draftValue(){return {text:editor.value,editing:modernEditing,create:modernCreate,dirty:modernDirty};}
async function modernPersist(){
 if(!draftReady)throw Error('Borrador no recuperado');
 await modernAPI().writeDraft(draftValue());
 draftStatus.textContent='Borrador conservado cifrado en este navegador.';
}
window.addEventListener('beforeunload',e=>{if(modernDirty||modernWorking||importNotes){e.preventDefault();e.returnValue='';}});
editor.addEventListener('input',()=>{
 modernDirty=true;clearTimeout(modernDraftTimer);
 modernDraftTimer=setTimeout(()=>modernPersist().catch(()=>{draftStatus.textContent='No se pudo conservar el borrador. Mantén abierta esta pestaña.';}),250);
});
async function restoreModernDraft(){
 if(draftRead||draftReady||!modernAPI()?.status())return;
 draftRead=true;
 try{
  const d=await modernAPI().readDraft();
  if(d!==null){
   if(typeof d.text!=='string'||d.text.length>10000||typeof d.dirty!=='boolean')throw Error('Borrador incompatible');
   editor.value=d.text;modernEditing=d.editing??null;modernCreate=d.create??null;modernDirty=d.dirty;
  }
  draftReady=true;draftStatus.textContent='Borrador cifrado disponible en este dispositivo.';
  if(!modernWorking)editor.disabled=false;
 }catch(e){draftStatus.textContent='No se pudo recuperar el borrador: '+e.message+'. No se sobrescribirá.';editor.disabled=true;}
 finally{draftRead=false;}
}
async function tryImport(){
 if(!importNotes||importRunning||!modernAPI()?.available())return;
 importRunning=true;
 try{
  const r=await modernAPI().change('import',{notes:importNotes});
  const snap=modernAPI().status();
  const complete=importNotes.every(n=>snap?.notes.some(x=>x.confirmed&&x.note.id===n.id&&x.note.text===n.text&&x.note.createdAt===n.createdAt&&x.note.updatedAt===n.updatedAt&&(x.note.mood??null)===(n.mood??null)));
  if(complete&&!r.conflicts){modernStatus.textContent=importNotes.length+' anotaciones originales confirmadas en la bóveda moderna. Archivo anterior conservado.';importNotes=null;}
  else modernStatus.textContent='Importación en cola o con diferencias. Los originales se conservan; pulsa Actualizar para comprobar.';
 }catch(e){modernStatus.textContent='Importación no confirmada: '+e.message+'. Las anotaciones originales permanecen intactas.';}
 finally{importRunning=false;}
}
function renderModernSpace(){
 const api=modernAPI(),active=!!api?.available()&&!token;
 modernBox.hidden=!active;
 if(!active){modernList.replaceChildren();if(!modernDirty&&!modernWorking){editor.value='';draftReady=false;modernEditing=null;modernCreate=null;}return;}
 const snap=api.status();modernList.replaceChildren();
 if(!snap){modernCount.textContent='Consultando bóveda…';editor.disabled=true;return;}
 void restoreModernDraft();
 modernCount.textContent=snap.notes.length+' anotación(es) moderna(s)'+(snap.conflicts?' · '+snap.conflicts+' conflicto(s) conservado(s)':'');
 for(const row of snap.notes){
  const n=row.note,card=document.createElement('article');card.className='esp-note';
  const date=document.createElement('time');date.textContent=new Date(n.createdAt).toLocaleString('es-ES');
  const text=document.createElement('p');text.textContent=n.text.length>220?n.text.slice(0,220)+'…':n.text;
  const actions=document.createElement('div');actions.className='esp-actions';
  const open=document.createElement('button');open.type='button';open.className='button secondary';open.textContent='Abrir / editar';
  open.disabled=modernWorking||!row.confirmed||!draftReady;
  open.onclick=async()=>{if(modernWorking||!draftReady||(modernDirty&&!confirm('¿Descartar los cambios sin guardar?')))return;editor.value=n.text;modernEditing={id:n.id,head:row.head,mood:n.mood};modernCreate=null;modernDirty=false;try{await modernPersist();}catch(e){modernStatus.textContent=e.message;}editor.focus();};
  const del=document.createElement('button');del.type='button';del.className='button secondary';del.textContent='Eliminar';
  del.disabled=modernWorking||modernDirty||!row.confirmed;
  del.onclick=async()=>{if(modernWorking||modernDirty||!confirm('¿Eliminar esta anotación de la vista moderna? La revisión cifrada se conserva en las copias.'))return;modernLock(true);try{await api.change('delete',{id:n.id,head:row.head});if(modernEditing?.id===n.id){editor.value='';modernEditing=null;modernCreate=null;await modernPersist();}modernStatus.textContent='Eliminación incorporada al ciclo moderno.';}catch(e){modernStatus.textContent=e.message;}finally{modernLock(false);renderModernSpace();}};
  const label=document.createElement('small');label.textContent=row.confirmed?'Confirmada':'Pendiente de sincronización';
  actions.append(open,del);card.append(date,text,label,actions);modernList.append(card);
 }
}
$('esp-modern-save').onclick=async()=>{
 if(modernWorking||!draftReady||!editor.value.trim())return;
 const api=modernAPI();if(!api?.available())return;
 const text=editor.value;
 if(!modernEditing&&!modernCreate){const now=new Date().toISOString();modernCreate={id:crypto.randomUUID(),createdAt:now,updatedAt:now};}
 modernLock(true);clearTimeout(modernDraftTimer);modernStatus.textContent='Cifrando y guardando…';
 try{
  await modernPersist();
  const action=modernEditing?'edit':'create';
  const args=modernEditing?{id:modernEditing.id,head:modernEditing.head,note:{text,mood:modernEditing.mood??null}}:{note:{...modernCreate,text,mood:null}};
  await api.change(action,args);
  const target=modernEditing?.id??modernCreate?.id;
  const row=api.status()?.notes.find(r=>r.note.id===target&&r.note.text===text);
  if(!row)throw Error('Guardado no visible todavía; conserva el borrador');
  modernDirty=false;modernEditing={id:target,head:row.head,mood:row.note.mood};modernCreate=null;
  await modernPersist();modernStatus.textContent=row.confirmed?'Anotación confirmada en la bóveda moderna.':'Anotación cifrada en cola; pendiente de confirmación.';
  window.dispatchEvent(new Event('rumbo:diario-guardado'));
 }catch(e){modernStatus.textContent='Guardado no confirmado: '+e.message;}
 finally{modernLock(false);renderModernSpace();}
};
$('esp-modern-new').onclick=async()=>{
 if(modernWorking||!draftReady||(modernDirty&&!confirm('¿Descartar los cambios sin guardar?')))return;
 editor.value='';modernDirty=false;modernEditing=null;modernCreate=null;
 try{await modernPersist();}catch(e){modernStatus.textContent=e.message;}editor.focus();
};
$('esp-modern-refresh').onclick=()=>{modernAPI()?.request();void tryImport();};
const importButton=document.createElement('button');importButton.className='button primary';importButton.type='button';importButton.textContent='Importar anotaciones a la bóveda moderna';
$('esp-export').before(importButton);
importButton.onclick=async()=>{
 if(busy||!token||dirty||importNotes)return mark('Guarda el borrador anterior y termina las operaciones pendientes antes de importar.');
 if(!confirm('¿Copiar '+notes.length+' anotaciones a la bóveda moderna sin borrar los originales?'))return;
 const copy=structuredClone(notes);
 if(!await leavePrivate(true))return;
 importNotes=copy;legacyBox.open=false;modernStatus.textContent='Importación preparada en memoria; los originales siguen guardados.';
 renderModernSpace();modernAPI()?.request();void tryImport();
};
window.addEventListener('rumbo:space-state',()=>{renderModernSpace();if(importNotes&&modernAPI()?.available()&&!importRunning){
 const snap=modernAPI().status();
 if(snap&&importNotes.every(n=>snap.notes.some(r=>r.confirmed&&r.note.id===n.id&&r.note.text===n.text&&r.note.createdAt===n.createdAt&&r.note.updatedAt===n.updatedAt&&(r.note.mood??null)===(n.mood??null)))){modernStatus.textContent=importNotes.length+' anotaciones confirmadas. Originales conservados.';importNotes=null;}
 else if(snap)modernStatus.textContent='Importación preparada. Pulsa Actualizar para continuar si sigue pendiente.';
}});
window.addEventListener('rumbo:integrations-state',renderModernSpace);
window.RumboSession?.subscribe(()=>queueMicrotask(()=>{renderModernSpace();if(importNotes)void tryImport();}));
window.addEventListener('rumbo:route-changed',()=>{renderModernSpace();if(importNotes)void tryImport();});
renderModernSpace();
"""
s=s.rstrip()[:-5]+ui+"\n})();\n"
p.write_text(s)
print("Mi espacio: interfaz moderna, recuperación anterior e importación preparada")
