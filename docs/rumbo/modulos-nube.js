import {planModuleSync} from './modulos-versiones.mjs';
(() => {
'use strict';
const root=document.getElementById('copias-rumbo'),session=window.RumboSession;
if(!root||!session)return;
const keys=['rumbo-asistente-v1','rumbo-organizacion-v1','rumbo-rutinas-hoy-v1','rumbo-mi-camino-v1'];
const panel=document.createElement('section');
panel.innerHTML='<h3>Copias automáticas de módulos</h3><p role="status" aria-live="polite">Abre el acceso privado.</p><button type="button" class="button secondary">Crear copia ahora</button><button type="button" class="button secondary">Consultar versiones remotas</button><ul></ul>';
root.append(panel);
const initial=document.createElement('section');initial.hidden=true;panel.append(initial);
let initialApproval=null;
const status=panel.querySelector('p'),buttons=panel.querySelectorAll('button'),list=panel.querySelector('ul');
const api='https://rumbo-entrenador.jose-arial.workers.dev/modules',enc=new TextEncoder(),dec=new TextDecoder();
let busy=false,generation=0;const verified=new Set(),graphCache=new Map();
const BASE='rumbo-modulos-sync-base-v1';
const b64=x=>{let s='';const a=new Uint8Array(x);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
async function key(pass,salt){const master=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},master,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
function snapshot(){const modules={};for(const k of keys){const raw=localStorage.getItem(k);if(raw===null)continue;const v=JSON.parse(raw);if(!validModule(k,v))throw Error('Formato local incompatible: '+k);modules[k]=v;}return modules;}
function validModule(k,v){
 if(!v||v.version!==1)return false;
 if(k==='rumbo-asistente-v1')return Array.isArray(v.items)&&Array.isArray(v.sessions)&&Array.isArray(v.priorityIds);
 if(k==='rumbo-organizacion-v1')return ['projects','reviews','plans','parks'].every(x=>Array.isArray(v[x]));
 if(k==='rumbo-rutinas-hoy-v1'||k==='rumbo-mi-camino-v1')return !!v.days&&typeof v.days==='object'&&!Array.isArray(v.days);
 return false;
}
async function run(browse=false){
 if(!session.available()){status.textContent='Abre el acceso privado para guardar las copias.';return;}
 if(busy||!navigator.onLine)return;busy=true;buttons.forEach(b=>b.disabled=true);
 const pass=session.use(),at=generation;
 const check=()=>{if(at!==generation||!session.available()||session.use()!==pass)throw Error('Sesión cerrada');};
 async function req(path='',body){check();const r=await fetch(api+path,{method:body?'POST':'GET',headers:{Authorization:'Rumbo '+b64(enc.encode(pass)),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(30000)});check();if(!r.ok){const e=Error('Servidor HTTP '+r.status);e.code=r.status;throw e;}return r.json();}
 async function open(id){const {snapshot:s}=await req('/'+id);if(!s||s.id!==id||s.version!==1)throw Error('Copia incompatible');const plain=dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(s.iv)},await key(pass,un64(s.salt)),un64(s.cipher)));if(await hash(plain)!==id)throw Error('Integridad incorrecta');const d=JSON.parse(plain);if(d.version!==1||!d.modules||Object.entries(d.modules).some(([k,v])=>!keys.includes(k)||!validModule(k,v))||Object.keys(d.modules).length!==s.count)throw Error('Contenido no válido');check();return {plain,d};}
 try{
  if(browse){
   const rows=[];let cursor='',pages=0;
   do{if(++pages>100)throw Error('Demasiadas versiones');const p=await req(cursor?'?cursor='+encodeURIComponent(cursor):'');if(!Array.isArray(p.versions))throw Error('Listado incorrecto');rows.push(...p.versions);cursor=p.cursor||'';}while(cursor);
   list.replaceChildren();for(const v of rows.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,30)){if(!/^[a-f0-9]{64}$/.test(v.id))continue;const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.textContent='Exportar copia cifrada '+(v.createdAt||v.id.slice(0,8));b.onclick=async()=>{if(!session.available()||session.use()!==pass||at!==generation)return;try{const {snapshot:s}=await req('/'+v.id);await open(v.id);const u=URL.createObjectURL(new Blob([JSON.stringify(s)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='rumbo-modulos-'+v.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}catch(e){status.textContent='Exportación no confirmada: '+e.message;}};const recover=document.createElement('button');recover.type='button';recover.className='button secondary';recover.textContent='Recuperar módulos ausentes';recover.onclick=async()=>{
 if(busy||!session.available()||session.use()!==pass||at!==generation)return;
 busy=true;recover.disabled=true;
 try{
  const {d}=await open(v.id);
  const missing=Object.entries(d.modules).filter(([k])=>localStorage.getItem(k)===null);
  if(!missing.length){status.textContent='Todos los módulos ya existen en este dispositivo. No se ha sustituido nada.';return;}
  if(!confirm('Recuperar '+missing.length+' módulos que no existen en este dispositivo? No se reemplazará ningún módulo existente.'))return;
  check();
  let restored=0;
  for(const [k,value] of missing){if(localStorage.getItem(k)!==null)continue;localStorage.setItem(k,JSON.stringify(value));restored++;}
  status.textContent=restored+' módulos recuperados. Recarga Rumbo para consultarlos.';
 }catch(e){status.textContent='Recuperación incompleta: '+e.message+'. No se han sustituido módulos existentes.';}
 finally{busy=false;recover.disabled=false;}
 };li.append(b,recover);list.append(li);}
   status.textContent=rows.length+' versiones remotas; ninguna ha sustituido tus datos locales.';return;
  }
  const modules=snapshot(),count=Object.keys(modules).length;
  const adapters=window.RumboModuleAdapters||{};
  const before=Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]));
  const baseline=localStorage.getItem(BASE);
  const stable=x=>Array.isArray(x)?'['+x.map(stable).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}':JSON.stringify(x);
  const same=(a,b)=>stable(a)===stable(b);
  initial.hidden=true;
  async function save(mods,parents){
   const count=Object.keys(mods).length;if(!count)return null;
   const plain=JSON.stringify({version:1,modules:mods,...(parents?{parents}: {})}),id=await hash(plain);
   if(verified.has(id))return id;
   let exists=true;try{await open(id);}catch(e){if(e.code!==404)throw e;exists=false;}
   if(!exists){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(pass,salt),enc.encode(plain));check();try{await req('',{version:1,id,count,createdAt:new Date().toISOString(),salt:b64(salt),iv:b64(iv),cipher:b64(cipher)});}catch(e){if(e.code!==409)throw e;}await open(id);}
   verified.add(id);return id;
  }
  // Keep the existing independent backup even if automatic merging is blocked.
  if(count)await save(modules,null);
  const rows=[];let cursor='',pages=0;
  do{if(++pages>100)throw Error('Demasiadas versiones');const p=await req(cursor?'?cursor='+encodeURIComponent(cursor):'');if(!Array.isArray(p.versions))throw Error('Listado incorrecto');rows.push(...p.versions);cursor=p.cursor||'';}while(cursor);
  const versions=[],legacy=[];
  for(const row of rows){
   if(!/^[a-f0-9]{64}$/.test(row.id))throw Error('Identificador incompatible');
   let d=graphCache.get(row.id);
   if(!d){d=(await open(row.id)).d;graphCache.set(row.id,d);}
   if(Object.hasOwn(d,'parents'))versions.push({id:row.id,parents:d.parents,modules:d.modules});
   else legacy.push(d.modules);
  }
  if(baseline&&!versions.some(v=>v.id===baseline))throw Error('Base local aún no visible en el servidor');
  let plan;
  if(!versions.length){
   // Legacy snapshots have no ancestry: absence might be deletion, not a missing record.
   const candidates={...modules},conflicts=[];
   for(const k of keys){
    const choices=[];
    for(const old of legacy){if(Object.hasOwn(old,k)&&!choices.some(v=>same(v,old[k])))choices.push(old[k]);}
    if(Object.hasOwn(modules,k)&&!choices.some(v=>same(v,modules[k])))choices.push(modules[k]);
    if(choices.length===1)candidates[k]=choices[0];
    else if(choices.length>1)conflicts.push({k,choices});
   }
   if(conflicts.length){
    const fingerprint=await hash(stable({modules,conflicts,legacy}));
    if(initialApproval?.fingerprint!==fingerprint){
     initial.replaceChildren();
     const intro=document.createElement('p');intro.textContent='Inicio de sincronización: existen copias antiguas diferentes. Selecciona la versión inicial de cada módulo; todas las copias anteriores seguirán disponibles.';initial.append(intro);
     const selections=[];
     const names={'rumbo-asistente-v1':'Mi día, tareas y productividad','rumbo-organizacion-v1':'Proyectos','rumbo-rutinas-hoy-v1':'Rutinas','rumbo-mi-camino-v1':'Mi camino'};
     for(const {k,choices} of conflicts){
      const label=document.createElement('label');label.textContent=names[k]||k;
      const select=document.createElement('select'),placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Selecciona una versión';select.append(placeholder);
      choices.forEach((v,i)=>{const option=document.createElement('option');option.value=String(i);const totals=Object.entries(v).filter(([,x])=>Array.isArray(x)||x&&typeof x==='object'&&Object.hasOwn(x,'days')).map(([name,x])=>name+': '+(Array.isArray(x)?x.length:Object.keys(x.days).length)).join(', ');option.textContent=(same(v,modules[k])?'Actual en este dispositivo':'Copia remota '+(i+1))+(totals?' · '+totals:'');select.append(option);});
      const preview=document.createElement('pre');preview.hidden=true;const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Ver contenido de la versión seleccionada';details.append(summary,preview);
      select.onchange=()=>{preview.hidden=select.value==='';preview.textContent=select.value===''?'':JSON.stringify(choices[Number(select.value)],null,2);};
      label.append(select);initial.append(label,details);selections.push({k,choices,select});
     }
     const apply=document.createElement('button');apply.type='button';apply.textContent='Confirmar versiones iniciales';apply.onclick=()=>{if(selections.some(x=>x.select.value===''))return;if(!confirm('¿Confirmar estas versiones iniciales? Las copias anteriores no se borrarán.'))return;initialApproval={fingerprint,selected:Object.fromEntries(selections.map(x=>[x.k,x.choices[Number(x.select.value)]]))};void run();};initial.append(apply);initial.hidden=false;
     status.textContent='Copias conservadas. Selección inicial necesaria solo para módulos con versiones antiguas incompatibles.';return;
    }
    Object.assign(candidates,initialApproval.selected);
   }
   if(!Object.keys(candidates).length){status.textContent='Sin módulos locales para copiar.';return;}
   plan={ok:true,modules:candidates,parents:[]};
  }else plan=planModuleSync(versions,{parents:baseline?[baseline]:[],modules});
  if(!plan.ok){status.textContent='Copias conservadas. Sincronización pendiente: '+plan.reason;return;}
  const changes=Object.entries(plan.modules).filter(([k,v])=>!same(v,modules[k]));
  if(keys.some(k=>Object.hasOwn(modules,k)&&!Object.hasOwn(plan.modules,k)))throw Error('No se permite borrar un almacén completo automáticamente');
  for(const [k,v] of changes){const a=adapters[k];if(!a||!a.validate(v)||!a.canApply(before[k]))throw Error('Módulo ocupado o incompatible: '+k);}
  const head=versions.find(v=>plan.parents.length===1&&v.id===plan.parents[0]);
  const id=head&&same(head.modules,plan.modules)?head.id:await save(plan.modules,plan.parents);
  check();
  if(keys.some(k=>localStorage.getItem(k)!==before[k])||localStorage.getItem(BASE)!==baseline)throw Error('Cambios locales durante la sincronización');
  for(const [k,v] of changes){if(!adapters[k].canApply(before[k]))throw Error('Módulo ocupado: '+k);}
  for(const [k,v] of changes)adapters[k].adopt(v,before[k]);
  if(id){localStorage.setItem(BASE,id);initialApproval=null;}
  status.textContent='Última sincronización: '+new Date().toLocaleTimeString('es-ES')+' · '+Object.keys(plan.modules).length+' almacenes verificados.';
 }catch(e){if(at===generation)status.textContent='Copia pendiente: '+e.message+'. Los datos locales se conservan.';}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
buttons[0].onclick=()=>void run();buttons[1].onclick=()=>void run(true);
session.subscribe(available=>{generation++;verified.clear();graphCache.clear();initialApproval=null;initial.replaceChildren();initial.hidden=true;list.replaceChildren();if(available)void run();else status.textContent='Acceso cerrado.';});
window.addEventListener('online',()=>void run());
window.addEventListener('pageshow',()=>void run());
window.addEventListener('focus',()=>void run());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void run();});
window.addEventListener('rumbo:assistant-changed',()=>void run());
setInterval(()=>{if(!document.hidden)void run();},30000);
if(session.available())void run();
})();