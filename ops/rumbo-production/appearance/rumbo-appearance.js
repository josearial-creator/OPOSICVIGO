/* Appearance only. Never read or change private data or session keys. */
(()=>{
 'use strict';
 const KEY='rumbo-appearance-v1', root=document.documentElement;
 const media=window.matchMedia('(prefers-color-scheme: dark)');
 const allowed=new Set(['light','dark','system']);
 let pref='system';
 function read(){try{const p=localStorage.getItem(KEY);return allowed.has(p)?p:'system';}catch{return 'system';}}
 function apply(){
  const actual=pref==='system'?(media.matches?'dark':'light'):pref;
  root.dataset.rumboTheme=actual;
  root.dataset.rumboAppearance=pref;
  root.style.colorScheme=actual;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content',actual);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',actual==='dark'?'#111b24':'#f5f7fa');
  document.querySelectorAll('input[name="rumbo-appearance"]').forEach(r=>{r.checked=r.value===pref;});
 }
 pref=read();apply();
 function bind(){
  const group=document.getElementById('rumbo-appearance-options');
  const status=document.getElementById('rumbo-appearance-status');
  if(!group)return;
  apply();
  group.addEventListener('change',event=>{
   const el=event.target;
   if(el.name!=='rumbo-appearance'||!allowed.has(el.value))return;
   pref=el.value;
   try{localStorage.setItem(KEY,pref);if(status)status.textContent='Preferencia guardada en este dispositivo.';}
   catch{if(status)status.textContent='Tema aplicado; el navegador no permite recordar la preferencia.';}
   apply();
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
 const changed=()=>{if(pref==='system')apply();};
 if(media.addEventListener)media.addEventListener('change',changed);else media.addListener(changed);
 window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null){pref=read();apply();}});
})();
