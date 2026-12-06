import {openProductionSession} from './production-session.mjs';
import {openBrowserIdentity} from './browser-device.mjs';
import {attachTaskBridge} from './production-task-bridge.mjs';
// Candidate-only mounting. Network is deliberately forbidden until release gates pass.
export function mountTaskCapture({win,doc,storage,indexedDB,legacySession,vaultId,onStatus=()=>{}}){
 if(!/^[a-f0-9]{32}$/.test(vaultId)||!legacySession?.subscribe)throw Error('Invalid local configuration');
 let generation=0,active=null,chain=Promise.resolve(),closed=false;
 const report=s=>{try{onStatus(s);}catch{}};
 function transition(){
  const at=++generation;
  chain=chain.catch(()=>{}).then(async()=>{
   if(active){const old=active;active=null;try{await old.bridge.close();}finally{await old.session.close();}}
   if(closed||at!==generation||!legacySession.available())return;
   const identity=await openBrowserIdentity(indexedDB,vaultId,win.crypto,'production');
   const session=await openProductionSession({indexedDB,identity,vaultId,baseUrl:'https://rumbo-private-sync.jose-arial.workers.dev',crypto:win.crypto,online:()=>false,fetcher:()=>{throw Error('Production network disabled');}});
   if(closed||at!==generation||!legacySession.available()){await session.close();return;}
   const bridge=attachTaskBridge({win,storage,session,deviceId:identity.deviceId,legacySession,onStatus:report});
   active={bridge,session};await bridge.capture();
  }).catch(()=>report({state:'pending',reason:'setup-or-storage'}));
  return chain;
 }
 const unsubscribe=legacySession.subscribe(transition);
 void transition();
 return {ready:()=>chain,retry:()=>active?.bridge.capture()??transition(),async close(){closed=true;unsubscribe();await transition();}};
}
// Actual candidate interface: no automatic provisioning and no secrets in configuration.
export function mountTaskPanel(win,doc){
 const root=doc.getElementById('copias-rumbo'),legacySession=win.RumboSession;
 if(!root||!legacySession)return;
 const panel=doc.createElement('section'),title=doc.createElement('h3'),status=doc.createElement('p');
 title.textContent='Sincronización de tareas';status.setAttribute('role','status');
 status.textContent='Migración pendiente. El almacenamiento original sigue activo.';
 panel.append(title,status);root.append(panel);
 // Vault configuration must be supplied by an authorized local provisioning step.
 const vaultId=doc.documentElement.dataset.rumboProductionVault;
 if(!vaultId)return;
 const messages={queued:'Captura cifrada en cola local. Envío desactivado.',pending:'Captura pendiente. Original conservado.',empty:'No hay tareas guardadas.'};
 try{mountTaskCapture({win,doc,storage:win.localStorage,indexedDB:win.indexedDB,legacySession,vaultId,onStatus:s=>{status.textContent=messages[s.state]??'Migración pendiente.';}});}
 catch{status.textContent='Configuración pendiente. Original conservado.';}
}
if(typeof window!=='undefined')mountTaskPanel(window,document);
