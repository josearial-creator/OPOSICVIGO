import {deriveSyncKey} from './sync-key.mjs';
import {openEncryptedStore,readEncryptedStore} from './encrypted-store.mjs';
import {openOutbox,enqueue,pending} from './revision-outbox.mjs';
import {sealRevision} from './revision-envelope.mjs';
import {createTransport} from './revision-transport.mjs';
import {createCoordinator} from './sync-coordinator.mjs';
const $=id=>document.getElementById(id);
const origin='https://rumbo-sync-lab.pages.dev';
const baseUrl='https://rumbo-yjs-experiment.jose-arial.workers.dev';
let session=null,busy=false,lastError='';
function explain(error){const m=String(error?.message||'');const http=/^Relay HTTP (\d{3})$/.exec(m);if(http)return 'HTTP '+http[1];if(error?.name==='TimeoutError'||error?.name==='AbortError')return 'Tiempo de conexión agotado';if(error instanceof TypeError)return 'Error de red o CORS: comprobar dominio del Worker y origen autorizado';if(error?.name==='OperationError')return 'Error de autenticación criptográfica';return 'Error local o respuesta incompatible';}
function render(){for(const id of ['send','pull','disconnect'])$(id).disabled=busy||!session;$('connect').disabled=busy||!!session||location.origin!==origin;}
async function run(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){$('status').textContent='Operación no completada: '+e.message;}finally{busy=false;render();}}
// Serialize periodic, foreground and manual operations through run().
function startAutomatic(s){
 const tick=()=>{if(session===s&&!busy)void run(sync);};
 const visible=()=>{if(document.visibilityState==='visible')tick();};
 const timer=setInterval(tick,30000);
 window.addEventListener('online',tick);
 document.addEventListener('visibilitychange',visible);
 s.stopAutomatic=()=>{clearInterval(timer);window.removeEventListener('online',tick);document.removeEventListener('visibilitychange',visible);};
}
async function sync(){const s=session,r=await s.coordinator.tick(),state=await readEncryptedStore(s.db,s.key);$('status').textContent='Estado: '+r.state+(r.state==='retry'?' · '+(lastError||'Reintento pendiente'):'');$('counts').textContent='Revisiones ficticias: '+state.revisions.length+' · cursor: '+state.cursor+' · envíos pendientes: '+(await pending(s.outbox)).length;}
$('connect').onclick=()=>run(async()=>{
 if(location.origin!==origin)throw Error('Origen de laboratorio incorrecto');
 const token=$('token').value;$('token').value='';
 if(token.length<32)throw Error('Token experimental demasiado corto');
 const key=await deriveSyncKey({secret:'PUBLIC-SYNTHETIC-DEMO-V2-NOT-A-SECRET',salt:new Uint8Array(32).fill(43)});
 const transport=createTransport({baseUrl,token,encrypted:true});
 const db=await openEncryptedStore(indexedDB,'rumbo-encrypted-synthetic-lab-v2');
 let outbox;
 try{outbox=await openOutbox(indexedDB,'rumbo-outbox-synthetic-lab-v2');session={key,db,outbox,coordinator:createCoordinator({db,outbox,key,transport,onError:e=>{lastError=explain(e);}}),deviceId:crypto.randomUUID()};await sync();startAutomatic(session);}
 catch(e){db.close();outbox?.close();session=null;throw e;}
});
$('send').onclick=()=>run(async()=>{if(!session)return;const s=session,id=crypto.randomUUID();await enqueue(s.outbox,await sealRevision({recordId:id,revisionId:id,deviceId:s.deviceId,parents:[],value:{text:'Registro ficticio de laboratorio'},at:new Date().toISOString()},s.key));await sync();});
$('pull').onclick=()=>run(async()=>{if(session)await sync();});
$('disconnect').onclick=()=>run(async()=>{if(!session)return;session.stopAutomatic?.();session.coordinator.stop();session.db.close();session.outbox.close();session=null;$('status').textContent='Desconectado.';});
if(location.origin!==origin)$('status').textContent='Esta página solo funciona en el dominio independiente previsto.';
render();
