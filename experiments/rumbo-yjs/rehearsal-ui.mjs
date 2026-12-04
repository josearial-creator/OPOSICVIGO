import {rehearseMigration} from './local-rehearsal.mjs';
import {newKeyMetadata} from './keys.mjs';
import {verifyRecoveryPackage} from './recovery-package.mjs';
import {mountRemoteInventory} from './remote-inventory-ui.mjs';
// Local rehearsal and explicit read-only remote inventory; no production-store writes.
const root=document.getElementById('copias-rumbo');
if(root&&!document.getElementById('rumbo-local-rehearsal')){
 const section=document.createElement('section');section.id='rumbo-local-rehearsal';section.className='install-area';
 const h=document.createElement('h3');h.textContent='Ensayo de migración cifrada';
 const p=document.createElement('p');p.textContent='Copia local de los almacenes de este navegador. No sustituye los datos originales ni incluye todavía los registros exclusivos de la nube. Guarda la frase por separado del archivo cifrado. El archivo sí contiene los registros locales y puede verificarse en otro navegador.';
 const form=document.createElement('form');
 const label=document.createElement('label');label.textContent='Frase de cifrado independiente (16 caracteres como mínimo)';
 const phrase=document.createElement('input');phrase.type='password';phrase.minLength=16;phrase.maxLength=1024;phrase.required=true;phrase.autocomplete='new-password';label.append(phrase);
 const button=document.createElement('button');button.type='submit';button.className='button secondary';button.textContent='Crear y verificar copia local';
 const status=document.createElement('p');status.setAttribute('role','status');
 const summary=document.createElement('ul');
 const download=document.createElement('button');download.type='button';download.className='button secondary';download.textContent='Descargar archivo de recuperación';download.disabled=true;
 let report=null;
 const recovery=document.createElement('form');
 const rh=document.createElement('h4');rh.textContent='Verificar un archivo de copia cifrada';
 const file=document.createElement('input');file.type='file';file.accept='.json,application/json';file.required=true;file.setAttribute('aria-label','Archivo de copia cifrada');
 const unlock=document.createElement('input');unlock.type='password';unlock.required=true;unlock.autocomplete='off';unlock.minLength=16;unlock.maxLength=1024;unlock.setAttribute('aria-label','Frase de recuperación');
 const verify=document.createElement('button');verify.type='submit';verify.className='button secondary';verify.textContent='Verificar archivo sin restaurar';
 const verified=document.createElement('p');verified.setAttribute('role','status');
 recovery.addEventListener('submit',async e=>{e.preventDefault();verify.disabled=true;verified.textContent='Comprobando archivo…';try{const selected=file.files[0];if(!selected||selected.size>70*1024*1024)throw Error('Invalid file');const result=await verifyRecoveryPackage(JSON.parse(await selected.text()),unlock.value);verified.textContent='Archivo cifrado válido: '+result.inventory.length+' almacenes recuperables. No se ha modificado ningún registro.';}catch{verified.textContent='No se ha podido abrir el archivo: comprueba la frase o la integridad de la copia.';}finally{unlock.value='';verify.disabled=false;}});
 recovery.append(rh,file,unlock,verify,verified);
 download.addEventListener('click',()=>{if(!report?.recoveryPackage)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report.recoveryPackage)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='rumbo-copia-local-cifrada.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 form.addEventListener('submit',async e=>{e.preventDefault();button.disabled=true;download.disabled=true;report=null;summary.replaceChildren();status.textContent='Verificando copia local…';
 const name='rumbo-yjs-local-rehearsal-'+crypto.randomUUID(),metadata=newKeyMetadata();
 // Retain public recovery metadata even if the storage operation fails.
 report=null;
 try{
 const result=await rehearseMigration({storage:localStorage,passphrase:phrase.value,name,metadata});
 report=result;download.disabled=false;
 for(const row of result.report){const li=document.createElement('li');li.textContent=row.key+' — '+({prepared:'Preparado',blocked:'Incompatible, original conservado','archive-only':'Solo archivado'}[row.status]||row.status);summary.append(li);}
 status.textContent='Copia local reabierta y verificada: '+result.inventory.length+' almacenes. '+(result.sourceUnchanged?'Originales sin cambios.':'El origen cambió durante la prueba; la copia corresponde al inicio.')+' No se ha activado la migración definitiva.';
 }catch{status.textContent='No se pudo verificar la copia local. Conserva los originales. No se ha generado un archivo verificado.';}
 finally{phrase.value='';button.disabled=false;}
 });
 form.append(label,button);section.append(h,p,form,status,summary,download,recovery);root.append(section);mountRemoteInventory(root);
}
