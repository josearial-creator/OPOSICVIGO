import {inventoryRemote,remoteReader} from './remote-inventory.mjs';
export function mountRemoteInventory(root){
 if(!root||document.getElementById('rumbo-remote-inventory'))return;
 const section=document.createElement('section');section.className='install-area';section.id='rumbo-remote-inventory';
 const h=document.createElement('h3');h.textContent='Inventario de registros en la nube';
 const p=document.createElement('p');p.textContent='Consulta de solo lectura con el acceso privado abierto. Las versiones son copias, no cantidades de registros únicos. No se descifra, migra ni sustituye información.';
 const button=document.createElement('button');button.type='button';button.className='button secondary';button.textContent='Comprobar almacenes remotos';
 const status=document.createElement('p');status.setAttribute('role','status');
 const list=document.createElement('ul');
 const names={history:'Historial',evolution:'Mi evolución',modules:'Módulos',favorites:'Favoritos',notes:'Mi espacio',training:'Prácticas y entrenamiento'};
 button.addEventListener('click',async()=>{button.disabled=true;list.replaceChildren();status.textContent='Consultando almacenes…';
 try{
 const result=await inventoryRemote(remoteReader(window.RumboSession));
 for(const row of result.report){const li=document.createElement('li');li.textContent=names[row.route]+': '+(row.status==='listed'?row.count+' '+(row.unit==='versions'?'versiones':'registros'):'No verificado');list.append(li);}
 status.textContent=result.allListed?'Seis almacenes consultados. Todavía falta comprobar contenido e integridad antes de migrar.':'Inventario incompleto. No se ha modificado ningún dato.';
 }catch{status.textContent='Abre el acceso privado y vuelve a comprobar. No se ha modificado ningún dato.';}
 finally{button.disabled=false;}
 });
 section.append(h,p,button,status,list);root.append(section);
}
