(()=>{'use strict';
// Read-only inventory of legacy exports. Never writes browser storage or imports records.
const sources={
 'rumbo-asistente-v1':['items','sessions','priorityIds','energy','event','timer'],
 'rumbo-organizacion-v1':['projects','reviews','plans','parks'],
 'rumbo-evolucion-v1':['sessions','real','goals','draft'],
 'rumbo-rutinas-hoy-v1':['days'],
 'rumbo-mi-camino-v1':['days'],
 'rumbo-historial-importado-v1':['entries'],
 'rumbo-replica-v1':['favorites','notes']
};
const pending={
 'rumbo-asistente-v1':['priorityIds','energy','event','timer'],
 'rumbo-organizacion-v1':['reviews','plans','parks'],
 'rumbo-evolucion-v1':['draft'],
 'rumbo-replica-v1':['favorites','notes']
};
function count(v){return v===null||v===undefined?0:Array.isArray(v)?v.length:typeof v==='object'?Object.keys(v).length:1;}
async function hash(raw){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');}
async function previewLegacy(storage){
 const rows=[];
 for(const [key,fields] of Object.entries(sources)){
  const raw=storage.getItem(key);
  if(raw===null){rows.push({key,status:'absent'});continue;}
  try{
   const value=JSON.parse(raw);
   if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid store');
   const counts=Object.fromEntries(fields.map(f=>[f,count(value[f])]));
   rows.push({key,status:'present',hash:await hash(raw),bytes:new TextEncoder().encode(raw).length,counts,pending:fields.filter(f=>(pending[key]||[]).includes(f)&&counts[f]>0)});
  }catch{rows.push({key,status:'invalid',hash:await hash(raw)});}
 }
 return {version:1,rows,manualSources:['Mi espacio: server notes and local encrypted drafts','Observatorio: unlocked vault export','Training and practice stores','Server-only records and synced favorites'],ready:false};
}

const labels={'rumbo-asistente-v1':'Mi día, tareas y concentración','rumbo-organizacion-v1':'Proyectos y planificación','rumbo-evolucion-v1':'Diario y Mi evolución','rumbo-rutinas-hoy-v1':'Rutinas','rumbo-mi-camino-v1':'Mi camino','rumbo-historial-importado-v1':'Historial recuperado','rumbo-replica-v1':'Favoritos y anotaciones locales'};
const fieldLabels={items:'tareas',sessions:'sesiones',priorityIds:'prioridades',energy:'energía',event:'evento',timer:'temporizador',projects:'proyectos',reviews:'revisiones',plans:'planes',parks:'actividades aparcadas',real:'situaciones',goals:'objetivos',draft:'borradores',days:'días',entries:'registros',favorites:'favoritos',notes:'anotaciones'};
function attach(){
 const root=document.getElementById('copias-rumbo');if(!root||document.getElementById('rumbo-migration-preview'))return;
 const section=document.createElement('section');section.id='rumbo-migration-preview';section.className='install-area';
 const h=document.createElement('h3');h.textContent='Inventario de migración';
 const p=document.createElement('p');p.textContent='Comprueba los almacenes de este dispositivo. No importa, borra ni transmite datos. Los registros exclusivos de la nube se verificarán por separado.';
 const button=document.createElement('button');button.type='button';button.className='button secondary';button.textContent='Comprobar mis registros';
 const status=document.createElement('p');status.setAttribute('role','status');
 const list=document.createElement('ul');list.hidden=true;
 button.addEventListener('click',async()=>{button.disabled=true;status.textContent='Comprobando…';list.hidden=true;
 try{const result=await previewLegacy(localStorage);const nodes=result.rows.map(row=>{const li=document.createElement('li');const name=document.createElement('strong');name.textContent=labels[row.key];li.append(name,document.createTextNode(' — '+(row.status==='absent'?'No encontrado en este navegador':row.status==='invalid'?'Formato incompatible; conservar original':Object.entries(row.counts).map(([field,n])=>(fieldLabels[field]||field)+': '+n).join(' · '))));return li;});list.replaceChildren(...nodes);list.hidden=false;status.textContent='Inventario local completado. No se ha modificado ningún dato. La migración todavía no está habilitada.';}catch{status.textContent='No se pudo completar el inventario. No se ha modificado ningún dato.';}finally{button.disabled=false;}});
 const remote=document.createElement('button');remote.type='button';remote.className='button secondary';remote.textContent='Comprobar anotaciones de Mi espacio';
 const remoteStatus=document.createElement('p');remoteStatus.setAttribute('role','status');
 remote.addEventListener('click',async()=>{
  remote.disabled=true;remoteStatus.textContent='Consultando el servidor privado…';
  try{
   if(typeof window.RumboPrivateSpace?.inventoryForMigration!=='function')throw Error('Inventario remoto no disponible');
   const r=await window.RumboPrivateSpace.inventoryForMigration();
   remoteStatus.textContent='Mi espacio: '+r.count+' anotaciones · '+r.withMood+' con estado de ánimo · '+r.characters+' caracteres. No se han importado ni modificado registros.';
  }catch{remoteStatus.textContent='No se pudo comprobar Mi espacio. Abre tu sesión privada, termina la edición y vuelve a Copias de seguridad.';}
  finally{remote.disabled=false;}
 });
 section.append(h,p,button,status,list,remote,remoteStatus);root.append(section);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attach,{once:true});else attach();

})();
