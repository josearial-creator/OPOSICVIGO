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
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
