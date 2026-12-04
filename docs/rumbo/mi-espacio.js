(() => {
'use strict';
const root=document.getElementById('mi-espacio');if(!root)return;
const endpointDefault='https://rumbo-entrenador.jose-arial.workers.dev';
const $=id=>document.getElementById(id), enc=new TextEncoder(),dec=new TextDecoder();
let token='',key=null,notes=[],editing=null,recognition=null,dirty=false,createId=null;
const mark=t=>{$('esp-status').textContent=t;};
function updateWordCount(){
 const words=$('esp-text').value.trim().split(/\s+/u).filter(Boolean).length;
 $('esp-word-count').textContent=words+' '+(words===1?'palabra':'palabras');
}
root.innerHTML=`
<div class="esp-header"><div class="esp-header-copy"><div class="eyebrow">TU CUADERNO PRIVADO</div><h2>Un lugar para tus ideas.</h2><p>No hace falta escribir mucho ni hacerlo perfecto. Una frase también cuenta.</p></div><div class="esp-header-art" aria-hidden="true"><svg viewBox="0 0 112 112" width="112" height="112" fill="none"><rect x="21" y="12" width="70" height="87" rx="11" fill="#F9FFFC" stroke="#AED8CB" stroke-width="2"/><path d="M39 32h35M39 45h29M39 58h35M39 71h19" stroke="#B6CFC8" stroke-width="3" stroke-linecap="round"/><path d="M83 51l17-17 8 8-17 17-13 5 5-13Z" fill="#0B6E64" stroke="#FBFFFD" stroke-width="2"/><path d="M83 51l8 8" stroke="#D7F4EA" stroke-width="2"/></svg></div></div>
<div class="esp-login">
 <div id="esp-login-form" class="esp-login-form">
  <label for="esp-password">Contraseña privada de Rumbo</label>
  <div class="esp-login-fields">
   <input id="esp-password" type="password" autocomplete="off" placeholder="Introduce tu contraseña privada">
   <button id="esp-connect" class="button primary" type="button">Entrar a Mi espacio</button>
  </div>
  <p class="assistant-muted">La contraseña se comprueba en el servidor y solo permanece en memoria durante esta sesión.</p>
 </div>
 <div id="esp-session" class="esp-session" hidden role="status" aria-live="polite">
  <span class="esp-session-dot" aria-hidden="true"></span>
  <div class="esp-session-description">
   <strong>Sesión privada abierta</strong>
   <small id="esp-session-count">Anotaciones disponibles</small>
  </div>
  <button id="esp-disconnect" class="button secondary" type="button" hidden>Cerrar sesión</button>
 </div>
</div>
<div id="esp-private" hidden>
 <section class="esp-writing-card" aria-labelledby="esp-writing-heading">
  <div class="esp-writing-top"><span class="esp-writing-icon" aria-hidden="true">✎</span><span id="esp-date-label" class="esp-writing-date"></span></div>
  <h3 id="esp-writing-heading">¿Qué tienes en mente?</h3>
  <p class="esp-writing-lead">Una idea, algo que recordar o simplemente lo que te apetezca contar.</p>
  <div class="esp-prompt-list" role="group" aria-label="Ideas para empezar a escribir">
   <button type="button" class="esp-prompt" data-esp-prompt="Hoy quiero recordar…">Algo que recordar</button>
   <button type="button" class="esp-prompt" data-esp-prompt="Se me ha ocurrido una idea…">Una idea</button>
   <button type="button" class="esp-prompt" data-esp-prompt="Hoy me ha pasado…">Mi día</button>
   <button type="button" class="esp-prompt" data-esp-prompt="Algo que tengo pendiente…">Un pendiente</button>
  </div>
  <label for="esp-text" class="esp-editor-label">Tu anotación</label>
  <textarea id="esp-text" rows="5" maxlength="10000" aria-describedby="esp-draft-status esp-word-count" placeholder="Escribe como te salga. Aquí no hay respuestas correctas."></textarea>
  <div class="esp-editor-meta"><span>Solo para ti · sin categorías obligatorias</span><span id="esp-word-count" aria-live="off">0 palabras</span></div>
 <div class="esp-actions">
  <button id="esp-save" class="button primary" type="button">Guardar</button>
  <button id="esp-new" class="button secondary" type="button" hidden>Nueva anotación</button>
  <button id="esp-mic" class="button secondary" type="button">Dictar</button>
 </div>
 <p class="assistant-muted" id="esp-draft-status">El borrador se conserva cifrado en este navegador.</p>
 </section>
 <div id="esp-mood" hidden><span>Si quieres, ¿cómo te encuentras?</span><div class="esp-actions"><button type="button" data-mood="bien" class="button secondary">Bien</button><button type="button" data-mood="regular" class="button secondary">Regular</button><button type="button" data-mood="mal" class="button secondary">Mal</button><button type="button" data-mood="" class="button secondary">Omitir</button></div></div>
 <div class="esp-list-heading"><h3>Anotaciones recientes</h3><span id="esp-count" aria-live="polite">0 anotaciones</span></div>
 <div id="esp-list"></div>
 <div class="esp-actions"><button id="esp-export" type="button" class="button secondary">Exportar mis anotaciones</button><button id="esp-delete-all" type="button" class="button secondary">Eliminar todas mis anotaciones</button></div>
</div>
<p id="esp-status" role="status" aria-live="polite"></p>`;
const endpoint=endpointDefault;
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
const auth=()=> 'Rumbo '+btoa(String.fromCharCode(...enc.encode(token)));
async function api(path='',method='GET',body) {
 const r=await fetch(endpoint+'/notes'+path,{method,headers:{Authorization:auth(),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});
 let data;try{data=await r.json();}catch{throw Error('El servidor no devolvió una respuesta válida');}
 if(!r.ok)throw Error(data.error||'Error del servidor');
 return data;
}
const bytesTo64=b=>btoa(String.fromCharCode(...new Uint8Array(b))),from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function makeKey(pass,salt){const raw=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:180000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
let draftWritable=false,saveQueue=Promise.resolve();
function persistDraft(value){
 if(!draftWritable||!key)return Promise.reject(Error('Borrador bloqueado'));
 const sessionKey=key,sessionSalt=activeSalt;
 const payload=JSON.stringify({version:2,text:value,createId:value?createId:null,editing:value?editing:null});
 saveQueue=saveQueue.catch(()=>{}).then(async()=>{
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},sessionKey,enc.encode(payload));
  const salt=bytesTo64(sessionSalt);
  localStorage.setItem('rumbo-mi-espacio-draft-v1',JSON.stringify({format:2,salt,iv:bytesTo64(iv),cipher:bytesTo64(cipher)}));
 });
 return saveQueue;
}
let activeSalt;
async function unlockDraft() {
 const existing=(()=>{try{return JSON.parse(localStorage.getItem('rumbo-mi-espacio-draft-v1')||'null');}catch{return null;}})();
 activeSalt=existing?.salt?from64(existing.salt):crypto.getRandomValues(new Uint8Array(16));
 key=await makeKey(token,activeSalt);
 if(existing?.iv&&existing?.cipher){
   try{const text=dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(existing.iv)},key,from64(existing.cipher)));let draft;try{draft=JSON.parse(text);}catch{}
   const structured=existing.format===2&&draft?.version===2&&typeof draft.text==='string';
   $('esp-text').value=structured?draft.text:text;
   createId=structured&&/^[a-f0-9-]{36}$/.test(draft.createId||'')?draft.createId:null;
   editing=structured&&/^[a-f0-9-]{36}$/.test(draft.editing||'')?draft.editing:null;
   dirty=!!$('esp-text').value;}
   catch {draftWritable=false;mark('El borrador anterior no se pudo recuperar. No se sobrescribirá.');return;}
 }
 draftWritable=true;updateWordCount();$('esp-draft-status').textContent='El borrador se conserva cifrado automáticamente.';
}
let timer;
let busy=false;
function lock(value){busy=value;root.querySelectorAll('button,input,textarea').forEach(el=>{el.disabled=value||(el.id==='esp-mic'&&!Recognizer);});}
function stopDictation(){if(recognition){recognition.abort();recognition=null;}$('esp-mic').textContent='Dictar';}
$('esp-text').addEventListener('input',()=>{
 updateWordCount();
 dirty=true;$('esp-new').hidden=true;$('esp-mood').hidden=true;
 clearTimeout(timer);timer=setTimeout(()=>persistDraft($('esp-text').value).then(()=>$('esp-draft-status').textContent='Borrador conservado.').catch(()=>$('esp-draft-status').textContent='No se pudo conservar el borrador; copia el texto antes de salir.'),250);
});
$('esp-date-label').textContent=new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long'}).format(new Date());
root.querySelectorAll('.esp-prompt').forEach(button=>button.addEventListener('click',()=>{
 const editor=$('esp-text');if(editor.disabled)return;
 // Solo orientar la escritura: no cambiar ni guardar notas ni sustituir borradores.
 editor.placeholder=button.dataset.espPrompt;
 editor.focus();
 root.querySelectorAll('.esp-prompt').forEach(x=>x.setAttribute('aria-pressed',String(x===button)));
}));
async function load(){const data=await api();if(!Array.isArray(data.notes))throw Error('Listado de anotaciones no válido');notes=data.notes;render();}
async function refreshNotes(){if(!token||busy||dirty||document.hidden||window.RumboNavigation?.current()!=='mi-espacio')return;const current=token;lock(true);try{const data=await api();if(token!==current||!Array.isArray(data.notes))return;const old=notes.find(n=>n.id===editing),next=data.notes.find(n=>n.id===editing);if(editing&&(!next||old?.updatedAt!==next.updatedAt)){editing=null;createId=null;$('esp-text').value='';updateWordCount();$('esp-new').hidden=true;$('esp-mood').hidden=true;mark('Anotación actualizada en otro dispositivo. Vuelve a abrirla.');}notes=data.notes;render();}catch(e){mark('No se pudo actualizar: '+e.message);}finally{lock(false);}}
function render(){
 const amount=notes.length, summary=amount+' '+(amount===1?'anotación':'anotaciones');
 $('esp-count').textContent=summary;
 $('esp-session-count').textContent=summary+' disponibles en el servidor';
 const list=$('esp-list');list.replaceChildren();
 if(!notes.length){
  const welcome=document.createElement('div');welcome.className='esp-empty-state';
  const symbol=document.createElement('span');symbol.className='esp-empty-icon';symbol.setAttribute('aria-hidden','true');symbol.textContent='✦';
  const h=document.createElement('strong');h.textContent='Tu cuaderno empieza aquí';
  const p=document.createElement('p');p.textContent='Cuando guardes tu primera nota, aparecerá en este espacio. Puedes comenzar con una sola frase.';
  const start=document.createElement('button');start.type='button';start.className='button secondary';start.textContent='Escribir mi primera nota';
  start.addEventListener('click',()=>{$('esp-text').focus();$('esp-text').scrollIntoView({block:'center',behavior:'smooth'});});
  welcome.append(symbol,h,p,start);list.append(welcome);return;
 }
 for(const n of notes){
  const card=document.createElement('article');card.className='esp-note';
  const date=document.createElement('time');date.textContent=new Date(n.createdAt).toLocaleString('es-ES');card.append(date);
  const excerpt=document.createElement('p');excerpt.textContent=n.text.length>220?n.text.slice(0,220)+'…':n.text;card.append(excerpt);
  const actions=document.createElement('div');actions.className='esp-actions';
  for(const [name,fn] of [
   ['Abrir',()=>{if(busy||(dirty&&!confirm('¿Descartar los cambios sin guardar?')))return;clearTimeout(timer);editing=n.id;createId=null;$('esp-text').value=n.text;dirty=false;$('esp-new').hidden=false;updateWordCount();$('esp-text').focus();mark('Anotación abierta. Puedes modificarla y guardar.');}],
   ['Editar',()=>{if(busy||(dirty&&!confirm('¿Descartar los cambios sin guardar?')))return;clearTimeout(timer);editing=n.id;createId=null;$('esp-text').value=n.text;dirty=false;$('esp-new').hidden=false;updateWordCount();$('esp-text').focus();}],
   ['Borrar',async()=>{if(!confirm('¿Borrar definitivamente esta anotación?'))return;try{await api('/'+n.id,'DELETE');notes=notes.filter(x=>x.id!==n.id);if(editing===n.id)editing=null;render();window.dispatchEvent(new Event('rumbo:diario-cambiado'));mark('Anotación borrada.');}catch(e){mark('No se pudo borrar: '+e.message);}}]
  ]){const btn=document.createElement('button');btn.type='button';btn.className='button secondary';btn.textContent=name;btn.addEventListener('click',fn);actions.append(btn);}
  card.append(actions);list.append(card);
 }
}
$('esp-password').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();$('esp-connect').click();}});
async function enterPrivate(pass,share){
 if(busy||!pass)return;
 token=pass;lock(true);
 try{
  await load();await unlockDraft();
  $('esp-private').hidden=false;$('esp-session').hidden=false;$('esp-login-form').hidden=true;
  $('esp-disconnect').hidden=false;$('esp-password').value='';
  if(draftWritable)mark('Acceso autorizado.');
  if(share)window.RumboSession?.unlock(pass);
  window.dispatchEvent(new Event('rumbo:diario-disponible'));
 }catch(e){token='';mark('No se pudo acceder: '+e.message);}
 finally{lock(false);}
}
async function leavePrivate(share=true){
 if(busy)return false;
 if(!token)return true;
 clearTimeout(timer);stopDictation();lock(true);
 try{if(dirty)await persistDraft($('esp-text').value);await saveQueue;}
 catch{mark('No se pudo conservar el borrador. Copia el texto antes de salir.');lock(false);return false;}
 token='';if(share)window.RumboSession?.lock();
 key=null;draftWritable=false;notes=[];editing=null;createId=null;dirty=false;
 $('esp-list').replaceChildren();$('esp-private').hidden=true;$('esp-session').hidden=true;
 $('esp-login-form').hidden=false;$('esp-disconnect').hidden=true;$('esp-text').value='';
 mark('Sesión cerrada.');lock(false);window.dispatchEvent(new Event('rumbo:diario-cerrado'));return true;
}
// Puente de solo lectura en memoria. No incluye contraseña, borrador ni metadatos de sesión.
window.RumboPrivateSpace=Object.freeze({
 close:()=>leavePrivate(true),
 // Read-only inventory: no note bodies, credentials or deletion history leave this module.
 async inventoryForMigration(){
  if(!token||$('esp-private').hidden||busy||dirty)throw Error('Abre Mi espacio y termina la edición antes de comprobar los registros.');
  const active=token,data=await api();
  if(token!==active||$('esp-private').hidden||busy||dirty)throw Error('La sesión o la edición cambió durante la comprobación.');
  if(!Array.isArray(data.notes)||data.notes.some(n=>!n||typeof n.id!=='string'||typeof n.text!=='string'||typeof n.createdAt!=='string'||typeof n.updatedAt!=='string')||new Set(data.notes.map(n=>n.id)).size!==data.notes.length)throw Error('Listado incompatible');
  return {count:data.notes.length,withMood:data.notes.filter(n=>n.mood!=null&&n.mood!=='').length,characters:data.notes.reduce((sum,n)=>sum+n.text.length,0)};
 },
 readForObservatory:()=>{
  if(!token||$('esp-private').hidden)return null;
  return notes.filter(n=>n&&typeof n.id==='string'&&typeof n.text==='string'&&typeof n.createdAt==='string')
   .map(n=>({id:n.id,text:n.text.slice(0,10000),createdAt:n.createdAt,updatedAt:n.updatedAt}));
 }
});
$('esp-connect').addEventListener('click',()=>{
 const pass=$('esp-password').value;
 if(!pass){mark('Introduce la contraseña privada.');return;}
 void enterPrivate(pass,true);
});
$('esp-disconnect').addEventListener('click',()=>{void leavePrivate(true);});
function connectIfShared(){
 if(token||busy||!window.RumboSession?.available())return;
 if(window.RumboNavigation?.current()!=='mi-espacio')return;
 void enterPrivate(window.RumboSession.use(),false);
}
window.RumboSession?.subscribe(available=>{
 if(available)connectIfShared();
 else if(token&&!busy)void leavePrivate(false);
});
window.addEventListener('rumbo:route-changed',e=>{
 if(e.detail?.route==='mi-espacio'){connectIfShared();void refreshNotes();}
});
window.addEventListener('focus',()=>void refreshNotes());
window.addEventListener('online',()=>void refreshNotes());
document.addEventListener('visibilitychange',()=>void refreshNotes());
setInterval(()=>void refreshNotes(),60000);
$('esp-save').addEventListener('click',async()=>{
 if(busy)return;
 const text=$('esp-text').value;
 if(!text.trim()){mark('Escribe primero una anotación.');return;}
 clearTimeout(timer);stopDictation();lock(true);mark('Guardando anotación…');
 try{
  if(!editing&&!createId)createId=crypto.randomUUID();
  let draftSafe=true;try{await persistDraft(text);}catch{draftSafe=false;}
  if(editing){const latest=(await api('/'+editing)).note;const previous=notes.find(n=>n.id===editing);if(!previous||latest?.updatedAt!==previous.updatedAt)throw Error('La anotación cambió en otro dispositivo. Copia tu texto antes de abrir la versión más reciente.');}
  const data=await api(editing?'/'+editing:'',editing?'PUT':'POST',{text,...(!editing?{createId}:{})});
  editing=data.note.id;createId=null;dirty=false;
  const index=notes.findIndex(x=>x.id===data.note.id);
  if(index>=0)notes[index]=data.note;else notes.unshift(data.note);
  notes.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));render();
  mark('Anotación guardada');$('esp-new').hidden=false;$('esp-mood').hidden=false;
  window.dispatchEvent(new Event('rumbo:diario-guardado'));
  if(draftSafe){try{await persistDraft('');}catch{draftSafe=false;}}
  $('esp-draft-status').textContent=draftSafe?'Guardada en el servidor privado.':'Guardada en el servidor privado; el borrador local anterior se conserva sin modificar.';
 }catch(e){mark('No se ha confirmado el guardado: '+e.message+' Conserva el texto y vuelve a intentarlo.');}
 finally{lock(false);}
});
$('esp-new').addEventListener('click',()=>{if(busy||(dirty&&!confirm('¿Descartar los cambios sin guardar?')))return;clearTimeout(timer);dirty=false;editing=null;createId=null;$('esp-text').value='';updateWordCount();$('esp-new').hidden=true;$('esp-mood').hidden=true;persistDraft('').catch(()=>{});$('esp-text').focus();mark('Nueva anotación.');});
$('esp-mood').addEventListener('click',async e=>{
 const mood=e.target.dataset?.mood;if(mood===undefined)return;
 if(!editing){$('esp-mood').hidden=true;return;}
 try{
 const note=notes.find(x=>x.id===editing);if(!note)return;
 const {note:updated}=await api('/'+editing,'PUT',{text:note.text,mood:mood||null});
 notes=notes.map(x=>x.id===updated.id?updated:x);$('esp-mood').hidden=true;mark('Preferencia guardada.');
 }catch(e){mark('No se pudo guardar el estado de ánimo: '+e.message);}
});
$('esp-export').addEventListener('click',()=>{
 const blob=new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),notes},null,2)],{type:'application/json'});
 const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='rumbo-mi-espacio.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);
 mark('Exportación preparada. El archivo contiene información personal.');
});
$('esp-delete-all').addEventListener('click',async()=>{
 if(!confirm('¿Eliminar DEFINITIVAMENTE todas tus anotaciones del servidor? Esta operación no se puede deshacer.'))return;
 try{await api('','DELETE');notes=[];editing=null;$('esp-text').value='';$('esp-mood').hidden=true;$('esp-new').hidden=true;await persistDraft('');render();window.dispatchEvent(new Event('rumbo:diario-cambiado'));mark('Anotaciones y borrador eliminados.');}
 catch(e){mark('No se pudieron eliminar todas: '+e.message);}
});
const Recognizer=window.SpeechRecognition||window.webkitSpeechRecognition;
if(!Recognizer){$('esp-mic').disabled=true;$('esp-mic').title='Dictado no disponible en este navegador';}
else $('esp-mic').addEventListener('click',()=>{
 if(busy)return;
 if(recognition){recognition.stop();return;}
 const r=new Recognizer();recognition=r;r.lang='es-ES';r.interimResults=false;
 $('esp-mic').textContent='Detener dictado';mark('Micrófono activo. Revisa el texto antes de guardar.');
 r.onresult=e=>{if(!token)return;const t=[...e.results].map(x=>x[0].transcript).join(' ');$('esp-text').value=($('esp-text').value+' '+t).trim();$('esp-text').dispatchEvent(new Event('input'));mark('Dictado terminado. Revisa el texto antes de guardar.');};
 r.onerror=()=>mark('No se pudo transcribir. Puedes escribir manualmente.');
 r.onend=()=>{recognition=null;$('esp-mic').textContent='Dictar';};
 try{r.start();}catch{recognition=null;$('esp-mic').textContent='Dictar';mark('No se pudo activar el micrófono.');}
});
})();