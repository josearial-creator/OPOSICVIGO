import {openBrowserIdentity} from './browser-device.mjs';
import {createPrivateClient} from './private-client.mjs';
import {generateRecoveryCode,transferKey,makeTestRecord,readTestPage} from './private-transfer.mjs';
let key=null,deviceId,cursor=0,pending=null;
const seen=new Map();
const vaultId='2f00d20f3309469b805214137f9fead8';
const $=id=>document.getElementById(id);
let client,connected=false,busy=false;
const status=s=>{$('status').textContent=s;};
function refresh(){
 $('connect').disabled=!client||busy||connected;
 $('disconnect').disabled=!client||busy||!connected;
 $('enroll').disabled=!client||busy||connected;
 $('secret').disabled=$('enroll').disabled;
 for(const id of ['generate-key','unlock-key','recovery'])$(id).disabled=busy||!connected||!!key;
 $('send-test').disabled=busy||!connected||!key;
 $('pull-test').disabled=busy||!connected||!key;
}
function explain(e){
 const m=String(e?.message??'');
 if(m.endsWith('401'))return 'No autorizado. Comprueba si este dispositivo está vinculado.';
 if(m.endsWith('429'))return 'Límite temporal de peticiones. No repitas la operación inmediatamente.';
 if(m.endsWith('503'))return 'Servidor experimental no disponible. No se han confirmado cambios.';
 if(m==='Invalid admin credential')return 'La credencial experimental debe tener 64 caracteres hexadecimales.';
 return 'No se pudo confirmar la operación. Comprueba la conexión o la configuración del laboratorio.';
}
async function run(action){
 if(busy||!client)return;
 busy=true;refresh();
 try{await action();}catch(e){connected=false;status(explain(e));}finally{busy=false;refresh();}
}
async function connect(){
 const session=await client.connect();connected=true;
 status('Sesión autenticada. Caduca: '+new Date(session.expiresAt).toLocaleString('es-ES'));
}
$('connect').addEventListener('click',()=>run(connect));
$('enroll').addEventListener('click',()=>run(async()=>{
 const secret=$('secret').value;$('secret').value='';
 status('Verificando autorización…');
 await client.enroll(secret);status('Dispositivo autorizado. Autenticando…');await connect();
}));
$('disconnect').addEventListener('click',()=>run(async()=>{
 await client.disconnect();connected=false;key=null;pending=null;cursor=0;seen.clear();$('recovery').value='';$('test-status').textContent='Sin clave activa.';$('records').replaceChildren();status('Sesión cerrada. La identidad del navegador se conserva.');
}));

$('generate-key').addEventListener('click',()=>{$('recovery').value=generateRecoveryCode();$('test-status').textContent='Copia el código en un lugar privado y pásalo al otro dispositivo antes de activar la clave. No lo compartas por chat.';});
$('unlock-key').addEventListener('click',()=>run(async()=>{
 const code=$('recovery').value.trim();$('recovery').value='';
 key=await transferKey(code,vaultId);
 $('test-status').textContent='Clave activa en memoria. Se comprobará al descifrar registros.';
}));
function renderRecords(){
 $('records').replaceChildren(...Array.from(seen.values(),r=>{const li=document.createElement('li');li.textContent=r.seq+' · '+r.label;return li;}));
}
$('send-test').addEventListener('click',()=>run(async()=>{
 pending??=await makeTestRecord({key,deviceId});
 const response=await client.append(pending.bytes);
 if(response.id!==pending.id||!Number.isSafeInteger(response.seq)||response.seq<1)throw Error('Invalid receipt');
 pending=null;$('test-status').textContent='Registro cifrado confirmado: '+response.seq+'. Pulsa recibir en ambos dispositivos.';
}));
$('pull-test').addEventListener('click',()=>run(async()=>{
 const page=await client.pull(cursor);
 const records=await readTestPage({page,after:cursor,key});
 for(const r of records)seen.set(r.id,r);
 cursor=page.cursor;renderRecords();
 $('test-status').textContent=seen.size+' registros descifrados y verificados.'+(page.more?' Pulsa recibir para continuar.':'');
}));

try{
 if(location.origin!=='https://rumbo-sync-lab.pages.dev')throw Error('Unexpected origin');
 const identity=await openBrowserIdentity(indexedDB,vaultId);
 deviceId=identity.deviceId;$('device').textContent=identity.deviceId;
 client=createPrivateClient({identity,vaultId});refresh();
 // Do not automatically create sessions on reload; avoids accidental concurrent session replacement.
 status('Identidad preparada. Conecta si ya está vinculada o autoriza una sola vez.');
}catch{$('device').textContent='Identidad no disponible';status('No se pudo preparar la identidad en este navegador.');refresh();}
