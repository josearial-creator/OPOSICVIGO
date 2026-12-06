(() => {
'use strict';
const root=document.getElementById('copias-rumbo'),session=window.RumboSession;
if(!root||!session)return;
const keys=['rumbo-asistente-v1','rumbo-organizacion-v1','rumbo-rutinas-hoy-v1','rumbo-mi-camino-v1','rumbo-preparacion-v1','rumbo-replica-v1','rumbo-observatorio-encrypted-v1','rumbo-mi-espacio-draft-v1'];
const panel=document.createElement('section');
panel.innerHTML='<h3>Copias automáticas de módulos</h3><p role="status" aria-live="polite">Abre el acceso privado.</p><button type="button" class="button secondary">Crear copia ahora</button><button type="button" class="button secondary">Consultar versiones remotas</button><button type="button" class="button secondary">Comparar módulos locales y remotos</button><button type="button" class="button secondary">Revisar copias históricas</button><button type="button" class="button secondary">Comparar registros individuales</button><ul></ul>';
root.append(panel);
const status=panel.querySelector('p'),buttons=panel.querySelectorAll('button'),list=panel.querySelector('ul');
const api='https://rumbo-entrenador.jose-arial.workers.dev/modules',enc=new TextEncoder(),dec=new TextDecoder();
let busy=false,generation=0;const verified=new Set();
const b64=x=>{let s='';const a=new Uint8Array(x);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
async function key(pass,salt){const master=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},master,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
function snapshot(){const modules={};for(const k of keys){const raw=localStorage.getItem(k);if(raw===null)continue;const v=JSON.parse(raw);if(!validModule(k,v))throw Error('Formato local incompatible: '+k);modules[k]=v;}return modules;}
function validModule(k,v){
 if(k==='rumbo-replica-v1')return !!v&&Array.isArray(v.records)&&Array.isArray(v.favorites)&&v.favorites.every(x=>typeof x==='string')&&v.notes&&typeof v.notes==='object'&&!Array.isArray(v.notes)&&Object.values(v.notes).every(x=>typeof x==='string'&&x.length<=20000);
 if(k==='rumbo-observatorio-encrypted-v1'||k==='rumbo-mi-espacio-draft-v1'){
  if(!v||Object.keys(v).sort().join(',')!==(k==='rumbo-observatorio-encrypted-v1'?'cipher,iv,salt,version':'cipher,format,iv,salt'))return false;
  return (k==='rumbo-observatorio-encrypted-v1'?v.version===1:v.format===2)&&typeof v.salt==='string'&&v.salt.length===24&&typeof v.iv==='string'&&v.iv.length===16&&typeof v.cipher==='string'&&v.cipher.length>=24&&v.cipher.length<=5500000&&[v.salt,v.iv,v.cipher].every(s=>/^[A-Za-z0-9+/]+={0,2}$/.test(s));
 }
 if(k==='rumbo-preparacion-v1')return !!v&&Array.isArray(v.units)&&v.units.length<=20000&&v.units.every(x=>x&&typeof x.unit==='string'&&x.unit.length>0&&x.unit.length<=200&&Array.isArray(x.exams)&&x.exams.length>0&&x.exams.every(i=>Number.isInteger(i)&&i>=0&&i<5)&&Number.isInteger(x.level)&&x.level>=0&&x.level<=4&&typeof x.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&typeof (x.notes??'')==='string'&&(x.notes??'').length<=2000)&&v.totals&&typeof v.totals==='object'&&!Array.isArray(v.totals)&&Object.entries(v.totals).every(([i,n])=>/^[0-4]$/.test(i)&&Number.isInteger(n)&&n>=1&&n<=100000);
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
  if(browse==='compare'||browse==='history'||browse==='records'){
   status.textContent='Comparando copias cifradas sin modificar datos…';list.replaceChildren();
   const captured=new Map(keys.map(k=>[k,localStorage.getItem(k)]));
   const rows=[],ids=new Set(),cursors=new Set();let cursor='';
   for(let page=0;;page++){if(page>=100)throw Error('Demasiadas páginas');const p=await req(cursor?'?cursor='+encodeURIComponent(cursor):'');if(!Array.isArray(p.versions))throw Error('Listado incorrecto');for(const v of p.versions){if(!/^[a-f0-9]{64}$/.test(v.id)||ids.has(v.id))throw Error('Identificador inválido o duplicado');ids.add(v.id);rows.push(v);}cursor=p.cursor||'';if(!cursor)break;if(typeof cursor!=='string'||cursors.has(cursor))throw Error('Paginación inválida');cursors.add(cursor);}
   rows.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))||a.id.localeCompare(b.id));
   if(browse==='history'){
    const names=['Tareas y productividad','Proyectos y organización','Rutinas','Mi camino','Preparación','Estudio','Observatorio cifrado','Borrador privado'];
    const missing=keys.filter(k=>captured.get(k)===null),found=new Map();
    const limit=200;let checked=0,errors=0;
    for(const row of rows.slice(0,limit)){
     check();status.textContent='Revisando copia '+(checked+errors+1)+' de '+Math.min(rows.length,limit)+'…';
     try{const {d}=await open(row.id);for(const k of missing)if(Object.hasOwn(d.modules,k)&&!found.has(k))found.set(k,{id:row.id,date:String(row.createdAt||'fecha desconocida')});checked++;}catch(e){check();errors++;}
    }
    check();if(keys.some(k=>localStorage.getItem(k)!==captured.get(k)))throw Error('Los datos locales cambiaron durante la consulta; repite la comparación');
    const complete=checked===rows.length&&errors===0;
    for(const k of missing){const li=document.createElement('li');li.textContent=names[keys.indexOf(k)]+': '+(found.has(k)?'Existe en una copia histórica ('+found.get(k).date+')':complete?'Ausente en las copias consultadas':'No localizado; revisión incompleta');if(found.has(k)){
     const candidate=found.get(k),recover=document.createElement('button');recover.type='button';recover.className='button secondary';recover.textContent='Recuperar este módulo';
     recover.onclick=async()=>{
      if(busy||!session.available()||session.use()!==pass||at!==generation)return;
      if(localStorage.getItem(k)!==null){status.textContent='El módulo ya existe. No se ha sustituido nada.';return;}
      if(!confirm('Recuperar '+names[keys.indexOf(k)]+' desde la copia de '+candidate.date+'? Puede contener información antigua. No se reemplazará ningún módulo existente.'))return;
      busy=true;recover.disabled=true;buttons.forEach(b=>b.disabled=true);
      try{
       const {d}=await open(candidate.id);check();
       if(!Object.hasOwn(d.modules,k)||!validModule(k,d.modules[k]))throw Error('Módulo incompatible');
       if(localStorage.getItem(k)!==null)throw Error('El módulo apareció durante la recuperación');
       const raw=JSON.stringify(d.modules[k]);localStorage.setItem(k,raw);
       if(localStorage.getItem(k)!==raw)throw Error('No se pudo confirmar la escritura local');
       li.textContent=names[keys.indexOf(k)]+': Recuperado. Recarga Rumbo para consultarlo.';
       status.textContent='Módulo recuperado y verificado localmente. No se han sustituido módulos existentes. Recarga Rumbo para consultar los datos.';
      }catch(e){if(at===generation)status.textContent='Recuperación no confirmada: '+e.message+'. No se ha solicitado sustituir ningún dato.';}
      finally{busy=false;recover.disabled=false;buttons.forEach(b=>b.disabled=false);}
     };li.append(recover);
    }list.append(li);}
    status.textContent='Copias históricas verificadas: '+checked+' de '+rows.length+'. '+errors+' no verificadas durante la consulta. '+(complete?'Revisión completa.':'Revisión parcial (máximo '+limit+' por consulta).')+' '+(missing.length?'':'No hay módulos locales ausentes. ')+'No se ha restaurado ni modificado ningún dato.';return;
   }
   const latest=rows[0];
   const remote=latest?(await open(latest.id)).d.modules:{};
   if(browse==='records'){
    const {diagnoseModule}=await import('./reconcile-records.mjs');
    check();
    const labels={items:'Tareas',sessions:'Sesiones de productividad',projects:'Proyectos',reviews:'Revisiones diarias',plans:'Planes semanales',parks:'Actividades aparcadas'};
    const report=[];
    for(const k of keys.slice(0,2)){
     const raw=captured.get(k),local=raw===null?null:JSON.parse(raw),other=Object.hasOwn(remote,k)?remote[k]:null;
     const name=k===keys[0]?'Tareas y productividad':'Proyectos y organización';
     if(local!==null&&!validModule(k,local))throw Error('Formato local incompatible');
     const result=diagnoseModule(k,local,other);
     if(result.state==='module-absent'){report.push(name+': no comparable; falta el módulo en '+(local===null&&other===null?'ambos lados':local===null?'este dispositivo':'la última copia remota'));continue;}
     for(const c of result.collections)report.push(labels[c.field]+': '+c.equal+' idénticos · '+c.localOnly+' solo locales · '+c.remoteOnly+' solo remotos · '+c.conflict+' conflictos');
     if(result.otherFieldsDiffer)report.push(name+': otros campos de configuración difieren');
    }
    check();if(keys.some(k=>localStorage.getItem(k)!==captured.get(k)))throw Error('Los datos locales cambiaron durante la consulta; repite la comparación');
    for(const line of report){const li=document.createElement('li');li.textContent=line;list.append(li);}
    status.textContent='Diagnóstico por registro frente a '+(latest?'la última copia remota ('+String(latest.createdAt||'fecha desconocida')+')':'un archivo remoto vacío')+'. Las ausencias no prueban eliminaciones. No se ha modificado ningún dato.';return;
   }
   const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
   const report=[];for(const k of keys){const raw=captured.get(k),has=Object.hasOwn(remote,k);let result;if(raw===null)result=has?'Solo en la última copia remota':'Ausente en ambas';else{const v=JSON.parse(raw);if(!validModule(k,v))throw Error('Formato local incompatible: '+k);result=!has?'Solo local respecto a la última copia':canonical(v)===canonical(remote[k])?'Contenido idéntico':'Contenido diferente';}report.push([k,result]);}
   check();if(keys.some(k=>localStorage.getItem(k)!==captured.get(k)))throw Error('Los datos locales cambiaron durante la consulta; repite la comparación');
   const names=['Tareas y productividad','Proyectos y organización','Rutinas','Mi camino','Preparación','Estudio','Observatorio cifrado','Borrador privado'];for(let i=0;i<report.length;i++){const li=document.createElement('li');li.textContent=names[i]+': '+report[i][1];list.append(li);}
   status.textContent='Comparación con '+(latest?'la última copia remota ('+String(latest.createdAt||'fecha desconocida')+')':'un archivo remoto vacío')+'. No demuestra equivalencia con todas las versiones ni modifica datos.';return;
  }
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
  const modules=snapshot(),count=Object.keys(modules).length;if(!count){status.textContent='Sin módulos locales para copiar.';return;}
  const plain=JSON.stringify({version:1,modules});if(enc.encode(plain).length>4400000)throw Error('La copia supera el límite remoto; conserva una exportación local');const id=await hash(plain);
  if(verified.has(id)){status.textContent='Copia de módulos ya verificada en esta sesión.';return;}
  status.textContent='Verificando copia cifrada…';
  let exists=true;try{await open(id);}catch(e){if(e.code!==404)throw e;exists=false;}
  if(!exists){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(pass,salt),enc.encode(plain));check();try{await req('',{version:1,id,count,createdAt:new Date().toISOString(),salt:b64(salt),iv:b64(iv),cipher:b64(cipher)});}catch(e){if(e.code!==409)throw e;}for(let attempt=0;;attempt++){try{await open(id);break;}catch(e){if(e.code!==404||attempt>=4)throw e;await new Promise(r=>setTimeout(r,2000*(attempt+1)));check();}}}
  verified.add(id);status.textContent='Copia cifrada verificada de '+count+' almacenes locales. No se han reemplazado registros.';
 }catch(e){if(at===generation)status.textContent='Copia pendiente: '+e.message+'. Los datos locales se conservan.';}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
buttons[0].onclick=()=>void run();buttons[1].onclick=()=>void run(true);buttons[2].onclick=()=>void run('compare');buttons[3].onclick=()=>void run('history');buttons[4].onclick=()=>void run('records');
session.subscribe(available=>{generation++;verified.clear();list.replaceChildren();if(available)void run();else status.textContent='Acceso cerrado.';});
let pendingTimer=null;
function schedule(){if(pendingTimer!==null)return;pendingTimer=setTimeout(()=>{pendingTimer=null;void run();},2500);}
for(const event of ['rumbo:assistant-changed','rumbo:projects-updated','rumbo:routines-saved','rumbo:path-saved','rumbo:preparation-saved','rumbo:study-updated','rumbo:observatory-saved','rumbo:private-draft-saved','rumbo:replica-saved'])window.addEventListener(event,schedule);
window.addEventListener('online',()=>void run());
window.addEventListener('focus',()=>void run());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void run();});
setInterval(()=>{if(!document.hidden)void run();},60000);
if(session.available())void run();
})();