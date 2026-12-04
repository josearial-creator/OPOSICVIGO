(()=>{'use strict';
function mount(){
 const root=document.getElementById('copias-rumbo');
 if(!root||document.getElementById('rumbo-rehearsal-loader'))return;
 const section=document.createElement('section');section.id='rumbo-rehearsal-loader';section.className='install-area';
 const h=document.createElement('h3');h.textContent='Copia local de migración (experimental)';
 const p=document.createElement('p');p.textContent='Opción independiente del sistema actual. No modifica ni sincroniza los registros originales.';
 const button=document.createElement('button');button.type='button';button.className='button secondary';button.textContent='Abrir herramienta de copia local';
 const status=document.createElement('p');status.setAttribute('role','status');
 button.addEventListener('click',async()=>{button.disabled=true;status.textContent='Abriendo herramienta…';try{
 const url=new URL('./rehearsal.bundle.mjs',location.href);
 if(url.origin!==location.origin)throw Error('Invalid origin');
 await import(url.href);
 if(!document.getElementById('rumbo-local-rehearsal'))throw Error('Tool unavailable');
 section.remove();
 }catch{status.textContent='Herramienta experimental no disponible en esta compilación. Las copias habituales siguen funcionando.';button.disabled=false;}});
 section.append(h,p,button,status);root.append(section);
 const remote=document.createElement('section');remote.className='install-area';remote.id='rumbo-remote-entry';
 const rh=document.createElement('h3');rh.textContent='Datos y seguridad en la nube';
 const rp=document.createElement('p');rp.textContent='Consulta los almacenes remotos sin crear una copia local ni introducir una frase de recuperación.';
 const rb=document.createElement('button');rb.type='button';rb.className='button secondary';rb.textContent='Abrir inventario remoto';
 const rs=document.createElement('p');rs.setAttribute('role','status');
 rb.addEventListener('click',async()=>{rb.disabled=true;rs.textContent='Abriendo inventario…';try{const url=new URL('./remote-inventory-ui.mjs',location.href);if(url.origin!==location.origin)throw Error('Invalid origin');const mod=await import(url.href);mod.mountRemoteInventory(root);const target=document.getElementById('rumbo-remote-inventory');if(!target)throw Error('Unavailable');remote.replaceWith(target);target.scrollIntoView({block:'nearest'});}catch{rs.textContent='Inventario no disponible. Las copias habituales siguen funcionando.';rb.disabled=false;}});
 remote.append(rh,rp,rb,rs);root.insertBefore(remote,section);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
