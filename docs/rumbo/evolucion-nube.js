(() => {
'use strict';
const store=window.RumboEvolutionStore,session=window.RumboSession,root=document.getElementById('mi-evolucion');
if(!store||!session||!root)return;
const panel=document.createElement('section'); panel.className='panel'; panel.id='evolucion-sync-panel'; panel.hidden=true;
panel.innerHTML='<h3>Sincronización privada de Mi evolución</h3><p role="status" aria-live="polite">Abre el acceso privado.</p><button type="button" class="button secondary">Sincronizar ahora</button>';
root.before(panel);
const status=panel.querySelector('p'),button=panel.querySelector('button');
const api='https://rumbo-entrenador.jose-arial.workers.dev/evolution',enc=new TextEncoder(),dec=new TextDecoder();
let busy=false,pending=false,timer,generation=0,lastAttempt=0;const mergedIds=new Set();
const b64=x=>{let s='';const a=new Uint8Array(x);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const count=d=>d.real.length+d.sessions.length+d.goals.length;
const canonical=d=>JSON.stringify({version:1,sessions:[...d.sessions].sort((a,b)=>a.id.localeCompare(b.id)),real:[...d.real].sort((a,b)=>a.id.localeCompare(b.id)),goals:[...d.goals].sort((a,b)=>a.id.localeCompare(b.id)),draft:null});
async function key(pass,salt){const master=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},master,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function open(s,pass,id){if(!s||s.id!==id||s.version!==1)throw Error('Copia incompatible');const salt=un64(s.salt),iv=un64(s.iv);if(salt.length!==16||iv.length!==12)throw Error('Copia dañada');const plain=dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},await key(pass,salt),un64(s.cipher)));if(await hash(plain)!==id)throw Error('Integridad incorrecta');const d=JSON.parse(plain);if(count(d)!==s.count)throw Error('Recuento incorrecto');return d;}
async function sync(){
 if(!session.available()){status.textContent='Copia local: abre el acceso privado para sincronizar.';return;}
 if(busy){pending=true;return;}if(!navigator.onLine){status.textContent='Sin conexión. Los registros locales se conservan.';return;}busy=true;lastAttempt=Date.now();button.disabled=true;
 const pass=session.use(),at=generation;
 const check=()=>{if(at!==generation||!session.available()||session.use()!==pass)throw Error('Sesión cerrada');};
 async function req(path='',body){check();const r=await fetch(api+path,{method:body?'POST':'GET',headers:{Authorization:'Rumbo '+b64(enc.encode(pass)),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(30000)});check();if(!r.ok){const e=Error('Servidor HTTP '+r.status);e.code=r.status;throw e;}return r.json();}
 try{
  status.textContent='Comprobando copias cifradas…';
  let cursor='',pages=0;const ids=new Set();
  do{if(++pages>100)throw Error('Demasiadas copias');const p=await req(cursor?'?cursor='+encodeURIComponent(cursor):'');if(!Array.isArray(p.versions))throw Error('Respuesta inválida');for(const v of p.versions){if(!/^[a-f0-9]{64}$/.test(v.id))throw Error('Identificador inválido');ids.add(v.id);}cursor=p.cursor||'';}while(cursor);
  const local=store.read(),plainLocal=canonical(local),localId=await hash(plainLocal);
  // Preserve the local version remotely before attempting any conflict-prone merge.
  async function save(d,plain,id){if(!ids.has(id)){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(pass,salt),enc.encode(plain));try{await req('',{version:1,id,count:count(d),createdAt:new Date().toISOString(),salt:b64(salt),iv:b64(iv),cipher:b64(cipher)});}catch(e){if(e.code!==409)throw e;}}let saved;for(let i=0;i<5;i++){try{saved=await req('/'+id);break;}catch(e){if(e.code!==404||i===4)throw e;await new Promise(r=>setTimeout(r,2000*(i+1)));}}await open(saved.snapshot,pass,id);check();mergedIds.add(id);}
  await save(local,plainLocal,localId);
  for(const id of ids){if(id===localId||mergedIds.has(id))continue;const r=await req('/'+id);const d=await open(r.snapshot,pass,id);check();store.merge(d);mergedIds.add(id);}
  const merged=store.read(),plain=canonical(merged),id=await hash(plain);if(id!==localId)await save(merged,plain,id);
  status.textContent='Última sincronización: '+new Date().toLocaleTimeString('es-ES')+' · Copia cifrada verificada: '+merged.real.length+' situaciones, '+merged.sessions.length+' sesiones y '+merged.goals.length+' objetivos. Los borradores de entrenamiento permanecen locales.';
 }catch(e){if(at===generation)status.textContent='Sincronización pendiente: '+e.message+'. Conserva tu copia local.';}
 finally{busy=false;button.disabled=false;if(pending){pending=false;schedule();}}
}
function schedule(){if(!session.available())return;if(busy){pending=true;return;}if(timer)return;timer=setTimeout(()=>{timer=null;void sync();},1000);}
function resume(){if(!document.hidden&&session.available()&&Date.now()-lastAttempt>5000)schedule();}
function showPanel(){panel.hidden=!['ev-diary','mi-evolucion'].includes(window.RumboNavigation?.current());}
window.addEventListener('rumbo:route-changed',()=>{showPanel();if(!panel.hidden&&session.available())schedule();});
window.addEventListener('focus',resume);
window.addEventListener('pageshow',resume);
document.addEventListener('visibilitychange',resume);
setInterval(resume,30000);
showPanel();
button.onclick=()=>void sync();
window.addEventListener('rumbo:evolution-changed',schedule);
window.addEventListener('online',schedule);
session.subscribe(connected=>{generation++;mergedIds.clear();if(connected)schedule();else{clearTimeout(timer);timer=null;status.textContent='Acceso cerrado. Copia local conservada.';}});
if(session.available())schedule();
})();