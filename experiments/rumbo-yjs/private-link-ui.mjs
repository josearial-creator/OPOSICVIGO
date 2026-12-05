import {openBrowserIdentity} from './browser-device.mjs';
import {createPrivateClient} from './private-client.mjs';
const vaultId='2f00d20f3309469b805214137f9fead8';
const $=id=>document.getElementById(id);
let client,connected=false,busy=false;
const status=s=>{$('status').textContent=s;};
function refresh(){
 $('connect').disabled=!client||busy||connected;
 $('disconnect').disabled=!client||busy||!connected;
 $('enroll').disabled=!client||busy||connected;
 $('secret').disabled=$('enroll').disabled;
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
 await client.disconnect();connected=false;status('Sesión cerrada. La identidad del navegador se conserva.');
}));
try{
 if(location.origin!=='https://rumbo-sync-lab.pages.dev')throw Error('Unexpected origin');
 const identity=await openBrowserIdentity(indexedDB,vaultId);
 $('device').textContent=identity.deviceId;
 client=createPrivateClient({identity,vaultId});refresh();
 // Do not automatically create sessions on reload; avoids accidental concurrent session replacement.
 status('Identidad preparada. Conecta si ya está vinculada o autoriza una sola vez.');
}catch{$('device').textContent='Identidad no disponible';status('No se pudo preparar la identidad en este navegador.');refresh();}
