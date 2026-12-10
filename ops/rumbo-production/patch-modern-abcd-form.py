#!/usr/bin/env python3
"""Add the modern ABCD form, keeping the legacy form and recovery intact."""
from pathlib import Path
import sys
base=Path(sys.argv[1])
p=base/"entrenamiento-rutinas.js"
s=p.read_text()
a=" let timer=null,step=0;"
assert s.count(a)==1
addition=""" // Modern personal records: volatile form and encrypted revision storage.
 const modernPanel=document.createElement('section');
 modernPanel.hidden=true;
 modernPanel.innerHTML=\`<p class="er-hint">Acceso moderno · registros cifrados en la bóveda de Rumbo. Los registros antiguos se conservan en su archivo original.</p>
 <form id="er-modern-form" class="er-form">
 <label>Situación<textarea name="situacion" required maxlength="3000" placeholder="¿Qué ocurrió?"></textarea></label>
 <label>Pensamiento<textarea name="pensamiento" required maxlength="3000" placeholder="¿Qué pensé?"></textarea></label>
 <label>Emoción<textarea name="emocion" required maxlength="3000" placeholder="¿Qué sentí?"></textarea></label>
 <label>Conducta<textarea name="conducta" required maxlength="3000" placeholder="¿Qué hice?"></textarea></label>
 <div><button type="submit" class="button primary">Guardar cifrado con fecha y hora</button></div></form>
 <div class="er-actions"><strong id="er-modern-count">Consultando bóveda…</strong><button type="button" class="button secondary" id="er-modern-refresh">Actualizar registros</button></div>
 <div class="er-scroll"><table><thead><tr><th>Fecha y hora</th><th>Situación</th><th>Pensamiento</th><th>Emoción</th><th>Conducta</th><th>Estado y acción</th></tr></thead><tbody id="er-modern-body"></tbody></table></div>
 <p id="er-modern-status" role="status" aria-live="polite"></p>\`;
 el.querySelector('#er-login').before(modernPanel);
 const mf=modernPanel.querySelector('form'),ms=modernPanel.querySelector('#er-modern-status');
 const mb=modernPanel.querySelector('#er-modern-body'),mc=modernPanel.querySelector('#er-modern-count');
 const oldLogin=el.querySelector('#er-login'),oldPrivate=el.querySelector('#er-private');
 let modernBusy=false,modernPending=null,wasModern=false;
 const mfFields=['situacion','pensamiento','emocion','conducta'];
 function fieldsDisabled(value){for(const node of mf.elements)node.disabled=value;}
 function modernRender(){
  const modern=window.RumboModernABCD,active=!!modern?.available();
  modernPanel.hidden=!active;
  if(!active){
   mb.replaceChildren();mc.textContent='Acceso moderno no disponible';
   if(wasModern){oldLogin.hidden=!!password;oldPrivate.hidden=!password;wasModern=false;}
   return;
  }
  wasModern=true;oldLogin.hidden=true;oldPrivate.hidden=true;
  const snapshot=modern.status();
  mb.replaceChildren();
  if(!snapshot){mc.textContent='Consultando bóveda…';return;}
  mc.textContent=snapshot.entries.length+' registro(s) moderno(s)'+(snapshot.conflicts?' · '+snapshot.conflicts+' conflicto(s) conservado(s)':'');
  for(const row of snapshot.entries){
   const tr=document.createElement('tr');
   for(const v of [dateText(row.entry.date),...mfFields.map(k=>row.entry[k])]){
    const td=document.createElement('td');td.textContent=v;tr.append(td);
   }
   const td=document.createElement('td');
   td.textContent=row.confirmed?'Confirmado ':'En cola ';
   if(row.confirmed){
    const btn=document.createElement('button');btn.type='button';btn.className='button secondary';btn.textContent='Eliminar';
    btn.disabled=modernBusy||!!modernPending;
    btn.onclick=async()=>{
     if(modernBusy||modernPending||!modern.available()||!confirm('¿Eliminar este registro de la vista sincronizada? Se conservará la revisión cifrada en el historial de la bóveda.'))return;
     modernBusy=true;fieldsDisabled(true);modernRender();
     try{await modern.change('delete',{id:row.entry.id,head:row.head});ms.textContent='Eliminación incorporada al ciclo moderno; su confirmación depende de la sincronización.';}
     catch(e){ms.textContent='Eliminación no confirmada: '+e.message;}
     finally{modernBusy=false;fieldsDisabled(false);modernRender();}
    };
    td.append(btn);
   }
   tr.append(td);mb.append(tr);
  }
  if(modernPending&&snapshot.entries.some(r=>r.entry.id===modernPending.id&&r.confirmed&&mfFields.every(k=>r.entry[k]===modernPending[k]))&&!modernBusy){
   modernPending=null;mf.reset();fieldsDisabled(false);ms.textContent='Registro confirmado en la bóveda moderna.';
  }
 }
 window.addEventListener('rumbo:abcd-state',modernRender);
 window.addEventListener('rumbo:integrations-state',modernRender);
 window.RumboSession?.subscribe(()=>queueMicrotask(modernRender));
 modernPanel.querySelector('#er-modern-refresh').onclick=()=>window.RumboModernABCD?.request();
 mf.onsubmit=async e=>{
  e.preventDefault();
  const modern=window.RumboModernABCD;
  if(modernBusy||!modern?.available())return;
  const fields=Object.fromEntries(mfFields.map(k=>[k,mf.elements[k].value.trim()]));
  if(!mfFields.every(k=>fields[k]&&fields[k].length<=3000))return;
  if(modernPending&&!mfFields.every(k=>modernPending[k]===fields[k])){
   ms.textContent='Hay un guardado sin confirmar. Restaura los campos originales y vuelve a intentar, o actualiza los registros antes de cambiarlo.';return;
  }
  modernPending??={...fields,id:crypto.randomUUID(),date:new Date().toISOString()};
  modernBusy=true;fieldsDisabled(true);modernRender();ms.textContent='Cifrando y guardando…';
  try{
   await modern.change('save',{entry:modernPending});
   const row=modern.status()?.entries.find(r=>r.entry.id===modernPending.id);
   if(row?.confirmed){modernPending=null;mf.reset();ms.textContent='Registro confirmado en la bóveda moderna.';}
   else if(row){modernPending=null;mf.reset();ms.textContent='Registro cifrado incorporado a la cola. La tabla distingue los envíos confirmados de los pendientes.';}
   else ms.textContent='Guardado no visible todavía. Actualiza los registros antes de modificar el formulario.';
  }catch(e){ms.textContent='Guardado no confirmado: '+e.message+'. Conserva los campos y vuelve a intentar con el mismo registro.';}
  finally{modernBusy=false;fieldsDisabled(false);modernRender();}
 };
 modernRender();
"""
p.write_text(s.replace(a,addition+a,1))
print("Formulario ABCD conectado a la bóveda moderna. Archivo anterior intacto.")
