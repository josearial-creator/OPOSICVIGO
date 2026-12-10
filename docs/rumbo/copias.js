(() => {
'use strict';
const root=document.getElementById('copias-rumbo');if(!root)return;
const KEYS=['rumbo-replica-v1','rumbo-asistente-v1','rumbo-organizacion-v1','rumbo-evolucion-v1','rumbo-historial-importado-v1','rumbo-rutinas-hoy-v1','rumbo-mi-camino-v1','rumbo-preparacion-v1'];
const enc=new TextEncoder(),dec=new TextDecoder();
root.innerHTML=`<h2>Copias privadas y aplicación instalable</h2>
<p>Descarga una copia cifrada de los registros locales compatibles de este navegador (favoritos locales, tareas, proyectos y evolución). Puedes trasladarla manualmente a otro dispositivo. Esta copia no incluye necesariamente los datos guardados solo en la nube, como notas privadas o favoritos sincronizados: comprueba y exporta esos datos desde sus propias secciones.</p>
<div class="backup-layout">
<section><h3>Copia cifrada</h3>
<label>Frase de cifrado (mínimo 12 caracteres)<input type="password" id="backup-pass" autocomplete="new-password"></label>
<label>Repetir frase para crear la copia<input type="password" id="backup-repeat" autocomplete="new-password"></label>
<label><input type="checkbox" id="backup-show"> Mostrar frases de cifrado</label>
<p id="backup-match" role="status" aria-live="polite"></p>
<button class="button primary" type="button" id="backup-export">Descargar copia cifrada</button>
<p>El archivo descargado contiene datos personales cifrados. Conserva la frase por separado; sin ella no se puede recuperar. No incluye contraseñas ni claves privadas.</p></section>
<section><h3>Recuperar en otro dispositivo</h3>
<label>Archivo de copia cifrada<input type="file" id="backup-file" accept=".json,application/json"></label>
<label>Frase de la copia seleccionada<input type="password" id="backup-restore-pass" autocomplete="off"></label>
<p>Verificar no cambia los datos. Recuperar requiere una confirmación y puede sustituir secciones; el historial privado solo añade registros.</p>
<button class="button secondary" type="button" id="backup-verify">Solo verificar copia</button>
<button class="button secondary" type="button" id="backup-import">Recuperar copia</button>
</section>
</div>
<p id="backup-status" class="backup-status" role="status" aria-live="polite"></p>
<section class="install-area"><h3>Instalar Rumbo</h3><button class="button secondary" id="install-rumbo" type="button">Instalar en este dispositivo</button><p id="install-status" role="status">La instalación depende del navegador. Sin conexión, las funciones de servidor no estarán disponibles.</p></section>`;
const $=id=>document.getElementById(id);
const status=(s)=>{$('backup-status').textContent=s;};
const passwordIds=['backup-pass','backup-repeat','backup-restore-pass'];
for(const id of passwordIds) {
  $(id).spellcheck=false;
  $(id).autocapitalize='off';
  $(id).autocomplete='off';
}
const refreshMatch=()=>{
  const a=$('backup-pass').value,b=$('backup-repeat').value;
  const valid=a.length>=12&&a===b;
  $('backup-match').textContent=!a&&!b?'Introduce la misma frase en ambos campos.':a.length<12?'Faltan caracteres: mínimo 12.':a!==b?'Las frases no coinciden.':'Las frases coinciden.';
  $('backup-export').disabled=busy||!valid;
};
let busy=false;
function setBusy(value){
  busy=value;
  $('backup-verify').disabled=value;
  $('backup-import').disabled=value;
  refreshMatch();
}
for(const id of passwordIds.slice(0,2))$(id).addEventListener('input',refreshMatch);
$('backup-show').addEventListener('change',()=>{
  for(const id of passwordIds)$(id).type=$('backup-show').checked?'text':'password';
});
refreshMatch();
const to64=b=>{let out='';const bytes=new Uint8Array(b);for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out);};
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function keyFor(pass,salt){const base=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:250000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
const inspect=()=>{
  const stores={};
  for(const k of KEYS){
    const text=localStorage.getItem(k);
    if(text!==null){if(text.length>4000000)throw Error('Datos demasiado grandes para esta copia.');stores[k]=JSON.parse(text);}
  }
  return {version:1,createdAt:new Date().toISOString(),stores};
};
function validData(d){
  if(!d||d.version!==1||!d.stores||typeof d.stores!=='object'||Array.isArray(d.stores))return false;
  const entries=Object.entries(d.stores);
  if(!entries.length||entries.some(([k,v])=>!KEYS.includes(k)||!v||typeof v!=='object'||Array.isArray(v)))return false;
  for(const [k,v] of entries) {
    if(k==='rumbo-preparacion-v1'&&(!Array.isArray(v.units)||v.units.length>20000||v.units.some(x=>!x||typeof x.unit!=='string'||!x.unit.trim()||x.unit.length>200||!Array.isArray(x.exams)||!x.exams.length||x.exams.some(i=>!Number.isInteger(i)||i<0||i>4)||!Number.isInteger(x.level)||x.level<0||x.level>4||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||typeof (x.notes??'')!=='string'||(x.notes??'').length>2000)||!v.totals||typeof v.totals!=='object'||Array.isArray(v.totals)||Object.entries(v.totals).some(([i,n])=>!/^[0-4]$/.test(i)||!Number.isInteger(n)||n<1||n>100000)))return false;
    if(k==='rumbo-replica-v1'&&(!Array.isArray(v.records)||!Array.isArray(v.favorites)||!v.notes||typeof v.notes!=='object'))return false;
    if(k==='rumbo-asistente-v1'&&(v.version!==1||!Array.isArray(v.items)||!Array.isArray(v.sessions)))return false;
    if(k==='rumbo-organizacion-v1'&&(v.version!==1||!Array.isArray(v.projects)))return false;
    if(k==='rumbo-evolucion-v1'&&(v.version!==1||!Array.isArray(v.sessions)||!Array.isArray(v.real)))return false;
    if(k==='rumbo-historial-importado-v1'&&(v.version!==1||!Array.isArray(v.entries)||v.entries.some(e=>!e||typeof e.id!=='string'||!['reflection','situation','quick'].includes(e.kind)||!e.payload||typeof e.payload!=='object')))return false;
    if(k==='rumbo-mi-camino-v1'&&(v.version!==1||!v.days||typeof v.days!=='object'||Array.isArray(v.days)||Object.entries(v.days).some(([day,item])=>!/^\d{4}-\d{2}-\d{2}$/.test(day)||!item||!Array.isArray(item.plan)||item.plan.length>3||item.plan.some(p=>typeof p!=='string'||!p.length||p.length>180)||typeof item.difficult!=='boolean'||!item.counts||typeof item.counts!=='object'||Array.isArray(item.counts)||Object.entries(item.counts).some(([id,n])=>!Object.hasOwn({plan:1,start:1,study:3,stop:2,return:2,meal:1,exercise:1,family:1,rest:1},id)||!Number.isInteger(n)||n<0||n>({plan:1,start:1,study:3,stop:2,return:2,meal:1,exercise:1,family:1,rest:1})[id])||(item.counts.plan&&!item.plan.length)||(item.difficult&&!item.counts.return))))return false;
    if(k==='rumbo-rutinas-hoy-v1'&&(v.version!==1||!v.days||typeof v.days!=='object'||Array.isArray(v.days)||Object.keys(v.days).length>730||Object.entries(v.days).some(([day,item])=>!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)||!item||!Array.isArray(item.routines)||!Array.isArray(item.pauses))))return false;
  }
  return true;
}
function validatePack(pack){
  if(!pack||pack.type!=='rumbo-copia-cifrada'||pack.version!==1||pack.kdf!=='PBKDF2-SHA256'||pack.iterations!==250000||pack.cipher!=='AES-256-GCM')throw Error('Formato de copia no reconocido.');
  const salt=from64(pack.salt),iv=from64(pack.iv),ciphertext=from64(pack.data);
  if(salt.length!==16||iv.length!==12||ciphertext.length<=16)throw Error('Parámetros de cifrado no válidos.');
  return {salt,iv,ciphertext};
}
async function decryptPack(pack,pass){
  const {salt,iv,ciphertext}=validatePack(pack);
  const key=await keyFor(pass,salt);
  let plain;
  try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ciphertext);}
  catch{throw Error('La frase no permite descifrar este archivo o el contenido cifrado está dañado.');}
  try{return JSON.parse(dec.decode(plain));}
  catch{throw Error('Se descifró el archivo, pero su contenido no es JSON válido.');}
}
function checkData(data){
  if(validData(data))return;
  const invalid=data&&data.stores&&typeof data.stores==='object'?Object.entries(data.stores).filter(([k,v])=>!validData({version:1,stores:{[k]:v}})).map(([k])=>KEYS.includes(k)?k:'almacén desconocido'):[];
  throw Error('Cifrado correcto, pero estructura no válida para restauración'+(invalid.length?': '+invalid.join(', '):'.'));
}
async function readSelected(){
  const f=$('backup-file').files?.[0],pass=$('backup-restore-pass').value;
  if(!f)throw Error('Selecciona el archivo de copia.');
  if(!pass)throw Error('Introduce la frase de la copia en el campo de recuperación.');
  if(f.size>10000000)throw Error('El archivo supera el límite de seguridad de 10 MB.');
  let pack;
  try{pack=JSON.parse(await f.text());}catch{throw Error('El archivo no contiene JSON válido.');}
  const restored=await decryptPack(pack,pass);
  checkData(restored);
  return restored;
}
$('backup-verify').addEventListener('click',async()=>{
  if(busy)return;
  setBusy(true);
  try{
    const restored=await readSelected();
    status('Copia verificada: cifrado y estructura correctos. Almacenes: '+Object.keys(restored.stores).length+'. No se han modificado los registros.');
  }catch(e){status('Verificación fallida: '+e.message);}
  finally{setBusy(false);}
});
$('backup-export').addEventListener('click',async()=>{
  if(busy)return;
  const pass=$('backup-pass').value;
  if(pass.length<12||pass!==$('backup-repeat').value){status('La frase debe tener al menos 12 caracteres y coincidir en ambos campos.');refreshMatch();return;}
  setBusy(true);
  try{
    if(window.RumboHistoryVault){
      const safeguard=await window.RumboHistoryVault.status();
      if(safeguard.archived>safeguard.current)throw Error('Hay registros archivados que no están en la pantalla. Recupéralos desde Diario antes de descargar la copia.');
      await window.RumboHistoryVault.protectCurrent();
    }
    const data=inspect();if(!Object.keys(data.stores).length)throw Error('No hay datos locales que exportar.');
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await keyFor(pass,salt);
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(data)));
    const pack={type:'rumbo-copia-cifrada',version:1,kdf:'PBKDF2-SHA256',iterations:250000,cipher:'AES-256-GCM',salt:to64(salt),iv:to64(iv),data:to64(ciphertext)};
    const serialized=JSON.stringify(pack);
    const checked=await decryptPack(JSON.parse(serialized),pass);
    if(JSON.stringify(checked)!==JSON.stringify(data))throw Error('La comprobación del contenido no coincide. No se descargó ninguna copia.');
    let warning='';
    try{checkData(checked);}catch(e){warning=' '+e.message;}
    const url=URL.createObjectURL(new Blob([serialized],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='rumbo-copia-cifrada-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    $('backup-pass').value='';$('backup-repeat').value='';
    status('Copia cifrada creada y descifrado comprobado automáticamente.'+warning+' Guarda el archivo y la frase por separado.');
  }catch(e){status('No se pudo generar la copia: '+e.message);}
  finally{setBusy(false);}
});
$('backup-import').addEventListener('click',async()=>{
  if(busy)return;
  setBusy(true);
  try{
    const restored=await readSelected();
    const raw=Object.fromEntries(Object.entries(restored.stores).map(([k,v])=>[k,JSON.stringify(v)]));
    if(Object.values(raw).some(x=>x.length>4000000))throw Error('Datos demasiado grandes.');
    // El nuevo registro de rutinas nunca se sustituye en silencio durante una restauración.
    const routinesKey='rumbo-rutinas-hoy-v1',storedRoutines=localStorage.getItem(routinesKey);
    if(raw[routinesKey]&&storedRoutines&&JSON.stringify(JSON.parse(storedRoutines))!==JSON.stringify(JSON.parse(raw[routinesKey])))
      throw Error('Las rutinas del navegador y las de la copia son diferentes. Exporta ambas antes de resolver el conflicto: no se han sobrescrito.');
    const caminoKey='rumbo-mi-camino-v1',storedCamino=localStorage.getItem(caminoKey);
    if(raw[caminoKey]&&storedCamino&&JSON.stringify(JSON.parse(storedCamino))!==JSON.stringify(JSON.parse(raw[caminoKey])))throw Error('Mi camino contiene avances diferentes en el navegador y la copia. No se sobrescribirán.');
    const preparationKey='rumbo-preparacion-v1',storedPreparation=localStorage.getItem(preparationKey);
    if(raw[preparationKey]&&storedPreparation&&JSON.stringify(JSON.parse(storedPreparation))!==JSON.stringify(JSON.parse(raw[preparationKey])))throw Error('Mi preparación contiene registros diferentes. No se sobrescribirán.');
    if(!confirm('¿Recuperar esta copia? Las demás secciones se sustituirán. El historial privado solo añadirá registros nuevos y conservará los existentes.')){status('Recuperación cancelada sin cambios.');return;}
    const HISTORY='rumbo-historial-importado-v1';
    const previous=Object.fromEntries(KEYS.filter(k=>k!==HISTORY).map(k=>[k,localStorage.getItem(k)]));
    try{
      for(const [k,v] of Object.entries(raw))if(k!==HISTORY)localStorage.setItem(k,v);
      if(restored.stores[HISTORY]){
        if(!window.RumboHistoryVault)throw Error('La bóveda del historial no está disponible: no se continuará la recuperación.');
        await window.RumboHistoryVault.mergeStore(restored.stores[HISTORY]);
      }
    }catch(e){
      for(const [k,v] of Object.entries(previous)){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch{}}
      throw Error('No se completó la recuperación; se intentó revertir las demás secciones sin borrar el historial: '+e.message);
    }
    status('Datos recuperados. El historial se ha combinado sin sustituciones. Recargando la página.');location.reload();
  }catch(e){status('No se recuperó la copia: '+e.message);}
  finally{setBusy(false);}
});
$('install-rumbo').addEventListener('click',()=>window.RumboInstall?.());
})();