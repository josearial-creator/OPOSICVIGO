/* Profile view. Identity comes from Cloudflare Access, not a local password.
   The edge policy must be enabled separately; this is not an authentication boundary. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const trigger=$('rumbo-profile-open'),dialog=$('rumbo-profile-dialog'),legacy=$('rumbo-access-open'),recovery=$('rumbo-profile-recovery');
if(!trigger||!dialog||!legacy||!recovery)return;
const status=$('rumbo-profile-status'),email=$('rumbo-profile-email'),logout=$('rumbo-profile-logout');
let generation=0,verified=false;
recovery.append(legacy);legacy.classList.remove('rumbo-access-open');
legacy.classList.add('rumbo-recovery-button');
const reset=()=>{verified=false;email.textContent='';logout.hidden=true;};
async function check(){
 const at=++generation;reset();status.textContent='Comprobando identidad…';
 try{
  const res=await fetch('/cdn-cgi/access/get-identity',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  if(!res.ok||!res.headers.get('content-type')?.includes('application/json'))throw Error('unverified');
  const data=await res.json();
  if(typeof data?.email!=='string'||data.email.length>254||!data.email.includes('@')||at!==generation)return;
  verified=true;email.textContent=data.email;logout.hidden=false;status.textContent='Identidad comprobada por Cloudflare Access.';
 }catch{if(at===generation)status.textContent='No hay una identidad de Cloudflare Access confirmada. El acceso moderno existente sigue siendo independiente.';}
}
trigger.onclick=()=>{dialog.showModal();void check();};
$('rumbo-profile-close').onclick=()=>dialog.close();
$('rumbo-profile-check').onclick=()=>void check();
dialog.addEventListener('close',()=>{generation++;reset();});
legacy.addEventListener('click',()=>{$('rumbo-settings-dialog')?.close();},true);
logout.onclick=async()=>{
 if(!verified||logout.disabled)return;
 if(!confirm('¿Cerrar tu acceso de Cloudflare? Guarda primero todos los formularios y anotaciones. Los registros guardados se conservan; otras aplicaciones de Cloudflare Access también pueden cerrar sesión.'))return;
 logout.disabled=true;
 try{
  if(window.RumboSession?.available()&&!(await window.RumboSession.signOut()))return;
  location.replace('/cdn-cgi/access/logout');
 }finally{logout.disabled=false;}
};
})();
