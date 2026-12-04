import {rehearseMigration} from './local-rehearsal.mjs';
import {newKeyMetadata} from './keys.mjs';
import {openRuntime} from './runtime.mjs';
import {legacyArchive} from './legacy-archive.mjs';
// No network transport, no production-store writes. Only explicit user action.
const root=document.getElementById('copias-rumbo');
if(root&&!document.getElementById('rumbo-local-rehearsal')){
 const section=document.createElement('section');section.id='rumbo-local-rehearsal';section.className='install-area';
 const h=document.createElement('h3');h.textContent='Ensayo de migración cifrada';
 const p=document.createElement('p');p.textContent='Copia local de los almacenes de este navegador. No sustituye los datos originales ni incluye todavía los registros exclusivos de la nube. Guarda la frase y el archivo de recuperación por separado.';
 const form=document.createElement('form');
 const label=document.createElement('label');label.textContent='Frase de cifrado independiente (16 caracteres como mínimo)';
 const phrase=document.createElement('input');phrase.type='password';phrase.minLength=16;phrase.maxLength=1024;phrase.required=true;phrase.autocomplete='new-password';label.append(phrase);
 const button=document.createElement('button');button.type='submit';button.className='button secondary';button.textContent='Crear y verificar copia local';
 const status=document.createElement('p');status.setAttribute('role','status');
 const summary=document.createElement('ul');
 const download=document.createElement('button');download.type='button';download.className='button secondary';download.textContent='Descargar archivo de recuperación';download.disabled=true;
 let report=null;
 download.addEventListener('click',()=>{if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='rumbo-recuperacion-local.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 form.addEventListener('submit',async e=>{e.preventDefault();button.disabled=true;download.disabled=true;report=null;summary.replaceChildren();status.textContent='Verificando copia local…';
 const name='rumbo-yjs-local-rehearsal-'+crypto.randomUUID(),metadata=newKeyMetadata();
 // Retain public recovery metadata even if the storage operation fails.
 report={version:1,name,metadata};download.disabled=false;
 try{
 const result=await rehearseMigration({storage:localStorage,passphrase:phrase.value,name,metadata});
 report=result;
 for(const row of result.report){const li=document.createElement('li');li.textContent=row.key+' — '+({prepared:'Preparado',blocked:'Incompatible, original conservado','archive-only':'Solo archivado'}[row.status]||row.status);summary.append(li);}
 status.textContent='Copia local reabierta y verificada: '+result.inventory.length+' almacenes. '+(result.sourceUnchanged?'Originales sin cambios.':'El origen cambió durante la prueba; la copia corresponde al inicio.')+' No se ha activado la migración definitiva.';
 }catch{status.textContent='No se pudo verificar la copia local. Conserva los originales y descarga los datos de recuperación del intento.';}
 finally{phrase.value='';button.disabled=false;}
 });
 form.append(label,button);section.append(h,p,form,status,summary,download);root.append(section);
}
