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
 for(const id of ['show-key','copy-key'])$(id).disabled=busy||!connected||!!key||!$('recovery').value;
 $('generate-key').disabled=busy||!connected||!!key||!!$('recovery').value;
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
 await client.disconnect();connected=false;key=null;pending=null;cursor=0;seen.clear();$('recovery').value='';hideRecovery();$('test-status').textContent='Sin clave activa.';$('records').replaceChildren();status('Sesión cerrada. La identidad del navegador se conserva.');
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
 key=await transferKey(code,vaultId);
 $('recovery').value='';hideRecovery();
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
