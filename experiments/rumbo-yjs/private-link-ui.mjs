import {sealRevision,openRevision} from './revision-envelope.mjs';
import {sharedTaskStates,createSharedTask,editSharedTask,resolveSharedTask,validateSharedTask} from './shared-task.mjs';
import {mountConflictDemo} from './conflict-demo.mjs';
import {openReceivedArchive,archivePage,restoreArchive} from './private-received-archive.mjs';
import {openOutbox,enqueue,pending as queued,flushOutbox,confirmed,retireConfirmed} from './revision-outbox.mjs';
import {createBrowserKeyStore} from './browser-key-store.mjs';
import {openBrowserIdentity} from './browser-device.mjs';
import {createPrivateClient} from './private-client.mjs';
import {generateRecoveryCode,transferKey,makeTestRecord,keyFingerprint} from './private-transfer.mjs';
let key=null,deviceId,cursor=0,outbox=null,archive=null,keyStore,remembered=false;
const seen=new Map(),incompatible=new Set();
const localTasks=new Map();let taskPending=0;
let fingerprint='',peerConfirmed=false,nextAuto=0;
const vaultId='2f00d20f3309469b805214137f9fead8';
const $=id=>document.getElementById(id);
let client,connected=false,busy=false,initialized=false,autoBlocked=false;
const status=s=>{$('status').textContent=s;};
function refresh(){
 $('connect').disabled=!client||busy||connected;
 $('disconnect').disabled=!client||busy||(!connected&&!key);
 $('enroll').disabled=!client||busy||connected;
 $('secret').disabled=$('enroll').disabled;
 for(const id of ['generate-key','unlock-key','recovery'])$(id).disabled=busy||!connected||!!key;
 for(const id of ['show-key','copy-key'])$(id).disabled=busy||!connected||!!key||!$('recovery').value;
 $('generate-key').disabled=busy||!connected||!!key||!!$('recovery').value;
 $('peer-fingerprint').disabled=busy||!connected||!key;
 $('confirm-peer').disabled=busy||!connected||!key||peerConfirmed;
 $('remember-key').disabled=busy||!connected||!key||!peerConfirmed||remembered||!keyStore;
 $('forget-key').disabled=busy||!keyStore||!remembered;
 $('send-test').disabled=busy||!key||!peerConfirmed||!outbox;
 $('flush-test').disabled=busy||!connected||!key||!peerConfirmed||!outbox||!navigator.onLine;
 $('pull-test').disabled=busy||!connected||!key;
 $('shared-task-create').disabled=!canEditTasks();
 for(const b of $('shared-task-list').querySelectorAll('button'))b.disabled=!canEditTasks();
}
function explain(e){
 const m=String(e?.message??'');
 if(m.endsWith('401'))return 'No autorizado. Comprueba si este dispositivo está vinculado.';
 if(m.endsWith('429'))return 'Límite temporal de peticiones. No repitas la operación inmediatamente.';
 if(m.endsWith('503'))return 'Servidor experimental no disponible. No se han confirmado cambios.';
 if(m==='Invalid admin credential')return 'La credencial experimental debe tener 64 caracteres hexadecimales.';
 return 'No se pudo confirmar la operación. Comprueba la conexión o la configuración del laboratorio.';
}
async function run(action,operation='session'){
 if(busy||!client||!initialized)return;
 if(operation!=='session')nextAuto=Date.now()+30000;
 busy=true;refresh();
 try{await action();}catch(e){
  if(operation==='session'||String(e?.message)==='Private relay HTTP 401'){connected=false;status(explain(e));}
  if(String(e?.message??'').endsWith('401')||String(e?.message??'').endsWith('403'))autoBlocked=true;
  if(operation==='session')nextAuto=Date.now()+(String(e?.message??'').endsWith('429')?60000:30000);
  if(operation!=='session'){
   const m=String(e?.message??'');
   if(m.endsWith('429'))nextAuto=Date.now()+60000;
   let detail=explain(e);
   if(e?.name==='OperationError')detail='No se pudo descifrar. Comprueba que ambos dispositivos usan el mismo código; puede existir un registro anterior cifrado con otro código.';
   else if(e?.name==='TypeError'||e?.name==='TimeoutError')detail='Error de red o tiempo de espera. Reintenta sin generar otro código.';
   else if(/^Private relay HTTP [0-9]{3}$/.test(m))detail=m;
   else if(m==='Outbox full')detail='Cola local llena. Conecta y envía los registros pendientes antes de crear más.';
   else if(['Invalid page','Invalid row','Envelope digest mismatch','Invalid receipt','Unexpected record','Invalid recovery code'].includes(m))detail=m;
   $('test-status').textContent=operation+': '+detail;
  }
 }finally{busy=false;refresh();}
}
async function connect(){
 status('Conectando dispositivo…');
 const session=await client.connect();connected=true;autoBlocked=false;nextAuto=0;
 status('Sesión autenticada. Caduca: '+new Date(session.expiresAt).toLocaleString('es-ES'));
}
$('connect').addEventListener('click',()=>{autoBlocked=false;void run(connect).then(autoReceive);});
$('enroll').addEventListener('click',()=>run(async()=>{
 const secret=$('secret').value;$('secret').value='';
 status('Verificando autorización…');
 await client.enroll(secret);status('Dispositivo autorizado. Autenticando…');await connect();
}));
$('disconnect').addEventListener('click',()=>run(async()=>{
 if(remembered){await keyStore.remove();remembered=false;}
 try{await client.disconnect();}catch{}connected=false;autoBlocked=true;key=null;if(outbox)outbox.close();outbox=null;if(archive)archive.close();archive=null;$('archive-status').textContent='Archivo cifrado conservado.';$('queue-status').textContent='Cola cifrada conservada; activa la clave para consultarla.';cursor=0;seen.clear();localTasks.clear();taskPending=0;incompatible.clear();fingerprint='';peerConfirmed=false;$('fingerprint').textContent='Sin huella';$('peer-fingerprint').value='';$('compatibility').textContent='Pendiente de comparar';$('incompatible').textContent='';$('recovery').value='';hideRecovery();$('test-status').textContent='Sin clave activa.';$('records').replaceChildren();$('shared-task-list').replaceChildren();$('shared-task-status').textContent='Sin clave activa.';$('key-storage').textContent='Clave retirada del navegador.';status('Sesión cerrada. La identidad del navegador se conserva.');
}));

function hideRecovery(){
 $('recovery').type='password';$('show-key').textContent='Mostrar código';$('show-key').setAttribute('aria-pressed','false');
}
$('recovery').addEventListener('input',refresh);
$('show-key').addEventListener('click',()=>{
 if($('recovery').type==='text'){hideRecovery();return;}
 $('recovery').type='text';$('show-key').textContent='Ocultar código';$('show-key').setAttribute('aria-pressed','true');
});
$('copy-key').addEventListener('click',async()=>{
 const code=$('recovery').value.trim();
 if(!/^R1-[a-f0-9]{64}$/.test(code)){$('test-status').textContent='Código incompleto o inválido.';return;}
 try{
  await navigator.clipboard.writeText(code);
  $('test-status').textContent='Código copiado. Guárdalo de forma privada antes de activar la clave.';
 }catch{
  $('recovery').type='text';$('show-key').textContent='Ocultar código';$('show-key').setAttribute('aria-pressed','true');
  $('recovery').focus();$('recovery').select();
  $('test-status').textContent='El navegador no permite copiar automáticamente. Copia manualmente el código seleccionado.';
 }
});
$('generate-key').addEventListener('click',()=>{if($('recovery').value)return;$('recovery').value=generateRecoveryCode();refresh();$('test-status').textContent='Copia el código en un lugar privado y pásalo al otro dispositivo antes de activar la clave. No lo compartas por chat.';});
$('unlock-key').addEventListener('click',()=>run(async()=>{
 const code=$('recovery').value.trim();
 const nextKey=await transferKey(code,vaultId);
 fingerprint=await keyFingerprint(code,vaultId);
 await prepareOutbox();await prepareArchive(nextKey);key=nextKey;
 $('fingerprint').textContent=fingerprint;peerConfirmed=false;
 $('compatibility').textContent='Compara la huella con el otro dispositivo antes de enviar.';
 $('recovery').value='';hideRecovery();
 $('test-status').textContent='Clave activa en memoria. Se comprobará al descifrar registros.';
},'Activar clave').then(autoReceive));
$('peer-fingerprint').addEventListener('input',()=>{
 peerConfirmed=false;$('compatibility').textContent='Pendiente de comparar';refresh();
});
$('confirm-peer').addEventListener('click',()=>{
 peerConfirmed=!!fingerprint&&$('peer-fingerprint').value.trim().toLowerCase()===fingerprint;
 $('compatibility').textContent=peerConfirmed?'Huellas coincidentes. Envío habilitado.':'Las huellas no coinciden. No envíes registros.';
 refresh();autoReceive();
});
$('remember-key').addEventListener('click',()=>run(async()=>{
 if(!peerConfirmed||!key||!keyStore)return;
 await keyStore.save({key,fingerprint,confirmed:true});remembered=true;
 $('key-storage').textContent='Clave guardada en este navegador. No se guarda el código de recuperación.';
},'Guardar clave'));
$('forget-key').addEventListener('click',()=>run(async()=>{
 await keyStore.remove();remembered=false;
 $('key-storage').textContent='Clave retirada del almacenamiento. Sigue activa hasta cerrar la sesión o recargar.';
},'Retirar clave'));
function canEditTasks(){return initialized&&!busy&&!!key&&peerConfirmed&&!!outbox&&!!archive&&taskPending===0;}
function allTaskStates(){return sharedTaskStates([...seen.values(),...localTasks.values()].filter((r,i,a)=>a.findIndex(x=>x.id===r.id)===i));}
function renderRecords(){
 const tasks=allTaskStates();
 $('shared-task-status').textContent='Tareas ficticias: '+tasks.length+(taskPending?' · Revisiones pendientes: '+taskPending:'');
 const list=$('shared-task-list');list.replaceChildren();
 for(const t of tasks){
  const li=document.createElement('li'),title=document.createElement('p');
  const describe=r=>r.deleted?'Eliminada':r.value.minutes+' minutos · '+(r.value.done?'Completada':'Pendiente');
  title.textContent='TAREA-'+t.id.slice(15,23)+' · '+t.revisions.length+' revisiones · '+({current:'Actual',conflict:'Conflicto',deleted:'Eliminada',incomplete:'Historial incompleto'}[t.graph.state]??t.graph.state);
  li.append(title);
  const heads=t.graph.heads.map(r=>r.revisionId).sort();
  const button=(label,action)=>{
   const b=document.createElement('button');b.textContent=label;b.disabled=!canEditTasks();
   b.addEventListener('click',()=>submitTask(t.id,heads,action));li.append(b);
  };
  for(const r of t.graph.heads){
   const p=document.createElement('p');p.textContent=(r.deviceId===deviceId?'Este dispositivo':'Otro dispositivo')+': '+describe(r);li.append(p);
   if(t.plan.state==='manual')button('Conservar '+describe(r),state=>resolveSharedTask(state,deviceId,heads,r.deleted?{deleted:true}:{deleted:false,value:r.value}));
  }
  if(t.graph.state==='current'){
   for(const minutes of [15,30,45])button(minutes+' minutos',state=>editSharedTask(state,deviceId,{minutes}));
   button('Cambiar completada/pendiente',state=>editSharedTask(state,deviceId,{done:!state.graph.heads[0].value.done}));
   button('Eliminar tarea ficticia',state=>editSharedTask(state,deviceId,{deleted:true}));
  }else if(t.plan.state==='mergeable')button('Combinar cambios',state=>resolveSharedTask(state,deviceId,heads));
  list.append(li);
 }
 $('records').replaceChildren(...Array.from(seen.values(),r=>{const li=document.createElement('li');li.textContent=r.seq+' · '+r.label;return li;}));
}
async function recoverPendingTasks(activeKey){
 const receipts=await confirmed(outbox);
 const received=receipts.filter(e=>seen.has(e.id));
 for(const e of received)if(seen.get(e.id).seq!==e.seq)throw Error('Receipt sequence mismatch');
 await retireConfirmed(outbox,received.map(e=>e.id));
 const entries=[...await queued(outbox),...receipts.filter(e=>!seen.has(e.id))];
 localTasks.clear();
 for(const e of entries){
  const {revision}=await openRevision(e.bytes,e.id,activeKey);
  if(revision.recordId.startsWith('synthetic-task:'))localTasks.set(e.id,{id:e.id,taskRevision:validateSharedTask(revision)});
 }
 taskPending=localTasks.size;
}
async function queueStatus(){
 if(!outbox)return;
 const count=(await queued(outbox)).length;
 $('queue-status').textContent='Registros cifrados pendientes: '+count;
}
function submitTask(id,heads,action){
 if(!canEditTasks())return;
 void run(async()=>{
  // Recheck local heads and durable outbox before accepting an edit.
  await recoverPendingTasks(key);
  if(taskPending)throw Error('Pending task revision');
  const state=id?allTaskStates().find(t=>t.id===id):null;
  if(id&&(!state||JSON.stringify(state.graph.heads.map(r=>r.revisionId).sort())!==JSON.stringify(heads)))throw Error('Conflict changed');
  const revision=action(state),envelope=await sealRevision(revision,key);
  await enqueue(outbox,envelope);await recoverPendingTasks(key);await queueStatus();renderRecords();
  $('test-status').textContent='Revisión guardada localmente y cifrada.';
  if(connected&&navigator.onLine){await sendPending();await receivePage();}
 },'Tarea compartida');
}
$('shared-task-create').addEventListener('click',()=>submitTask(null,[],()=>createSharedTask(deviceId)));
async function prepareOutbox(){
 if(outbox)outbox.close();
 outbox=await openOutbox(indexedDB,'rumbo-outbox-synthetic-private-v1-'+vaultId+'-'+deviceId+'-'+fingerprint);
 await queueStatus();
}
function applyReceived(records,bad){
 for(const seq of bad)incompatible.add(seq);
 for(const r of records)seen.set(r.id,r);
 $('incompatible').textContent=incompatible.size?'Registros no descifrados (conservados en el servidor): '+[...incompatible].join(', '):'Sin registros incompatibles detectados.';
 renderRecords();
 $('archive-status').textContent='Registros compatibles disponibles localmente: '+seen.size;
}
async function prepareArchive(activeKey){
 if(archive)archive.close();
 archive=await openReceivedArchive(indexedDB,vaultId,deviceId,fingerprint);
 const restored=await restoreArchive(archive,activeKey);
 seen.clear();incompatible.clear();cursor=restored.cursor;
 for(const r of restored.records)seen.set(r.id,r);
 await recoverPendingTasks(activeKey);
 applyReceived(restored.records,restored.incompatible);
}
async function sendPending(){
 if(!outbox||!peerConfirmed||!connected||!navigator.onLine)return;
 try{
  const result=await flushOutbox(outbox,{send:entry=>client.append(entry.bytes)},{limit:10,retainConfirmed:true});
  if(result.sent)$('test-status').textContent=result.sent+' envíos confirmados.';
 }finally{await queueStatus();}
}
$('send-test').addEventListener('click',()=>run(async()=>{
 const envelope=await makeTestRecord({key,deviceId});
 await enqueue(outbox,envelope);
 await queueStatus();
 $('test-status').textContent='Registro guardado localmente y cifrado.';
 if(connected&&navigator.onLine){await sendPending();await receivePage();}
},'Guardar o enviar'));
$('flush-test').addEventListener('click',()=>run(async()=>{await sendPending();await receivePage();},'Enviar pendientes'));
async function receivePage(){
 const page=await client.pull(cursor);
 const {records,incompatible:bad}=await archivePage(archive,page,cursor,key);
 cursor=page.cursor;for(const r of records)seen.set(r.id,r);await recoverPendingTasks(key);applyReceived(records,bad);
 $('test-status').textContent=seen.size+' registros descifrados y verificados.'+(page.more?' Hay más registros pendientes.':'');
 $('last-sync').textContent='Última recepción: '+new Date().toLocaleTimeString('es-ES');
}
$('pull-test').addEventListener('click',()=>run(receivePage,'Recibir'));
function autoReceive(){
 if(!initialized||!key||busy||!navigator.onLine||document.visibilityState!=='visible'||Date.now()<nextAuto)return;
 if(!connected){
  if(!remembered||autoBlocked)return;
  nextAuto=Date.now()+30000;
  void run(connect).then(()=>{if(connected)autoReceive();});return;
 }
 nextAuto=Date.now()+30000;
 void run(async()=>{await sendPending();await receivePage();},'Sincronización automática');
}
setInterval(autoReceive,30000);
window.addEventListener('online',()=>{
 refresh();
 autoReceive();
});
window.addEventListener('offline',refresh);
document.addEventListener('visibilitychange',autoReceive);

mountConflictDemo(document);
try{
 if(location.origin!=='https://rumbo-sync-lab.pages.dev')throw Error('Unexpected origin');
 const identity=await openBrowserIdentity(indexedDB,vaultId);
 deviceId=identity.deviceId;$('device').textContent=identity.deviceId;
 client=createPrivateClient({identity,vaultId});keyStore=createBrowserKeyStore(indexedDB,vaultId,deviceId);
 try{
  const saved=await keyStore.load();
  if(saved){
   fingerprint=saved.fingerprint;await prepareOutbox();await prepareArchive(saved.key);key=saved.key;peerConfirmed=saved.confirmed;remembered=true;
   $('fingerprint').textContent=fingerprint;$('peer-fingerprint').value=peerConfirmed?fingerprint:'';
   $('compatibility').textContent=peerConfirmed?'Coincidencia confirmada anteriormente.':'Pendiente de comparar';
   $('key-storage').textContent='Clave recuperada del navegador.';
   $('test-status').textContent='Clave recuperada. Registros locales disponibles; conexión automática si hay Internet.';
  }
 }catch{$('key-storage').textContent='No se pudo recuperar la clave guardada. Conserva tu código de recuperación.';}
 initialized=true;refresh();
 status(navigator.onLine?(remembered?'Identidad preparada. Iniciando conexión automática.':'Identidad preparada. Conecta si ya está vinculada o autoriza una sola vez.'):'Sin Internet. Puedes guardar registros si la clave está recuperada.');
 if('serviceWorker' in navigator){
  navigator.serviceWorker.register('/private-shell-sw.js',{scope:'/private-link',updateViaCache:'none'}).then(async registration=>{
   const show=async()=>{
    const cache=await caches.open('rumbo-private-shell-v175');
    const ready=!!navigator.serviceWorker.controller&&!!(await cache.match('/private-link'))&&!!(await cache.match('/private-link.bundle.mjs?v=175'));
    $('offline-shell').textContent=ready?'Copia de la interfaz preparada para abrir sin Internet.':'Preparando copia local; vuelve a abrir cuando esté activa.';
   };
   show();registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',show));
   navigator.serviceWorker.addEventListener('controllerchange',show);
  }).catch(()=>{$('offline-shell').textContent='No se pudo preparar la apertura sin Internet.';});
 }else $('offline-shell').textContent='Este navegador no permite la apertura sin Internet.';
 autoReceive();

}catch{$('device').textContent='Identidad no disponible';status('No se pudo preparar la identidad en este navegador.');refresh();}
