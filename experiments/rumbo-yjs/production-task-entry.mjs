import {createBrowserKeyStore} from './browser-key-store.mjs';
import {transferKey,keyFingerprint} from './private-transfer.mjs';
import {openProductionSession} from './production-session.mjs';
import {openBrowserIdentity} from './browser-device.mjs';
import {attachTaskBridge} from './production-task-bridge.mjs';
import {attachProgressBridge} from './production-progress-bridge.mjs';
import {attachObservatoryBridge} from './production-observatory-bridge.mjs';
import {attachTrainingArchive} from './production-training-archive.mjs';
import {attachPracticeBridge} from './production-practice-bridge.mjs';
import {attachHistoryBridge} from './production-history-bridge.mjs';
import {attachRoutineBridge} from './production-routine-bridge.mjs';
import {attachEvolutionBridge} from './production-evolution-bridge.mjs';
import {attachOrganizationBridge} from './production-organization-bridge.mjs';
import {attachModuleArchive} from './production-module-archive.mjs';
// Candidate-only mounting. Network is deliberately forbidden until release gates pass.
export function mountTaskCapture({win,doc,storage,indexedDB,legacySession,vaultId,onStatus=()=>{}}){
 if(!/^[a-f0-9]{32}$/.test(vaultId)||!legacySession?.subscribe)throw Error('Invalid local configuration');
 let generation=0,active=null,chain=Promise.resolve(),closed=false,refreshing=null;
 const report=s=>{try{onStatus(s);}catch{}};
 function transition(){
  const at=++generation;
  chain=chain.catch(()=>{}).then(async()=>{
   if(active){const old=active;active=null;try{await Promise.all([old.bridge.close(),old.archive.close(),old.organization.close(),old.evolution.close(),old.routines.close(),old.history.close(),old.path.close(),old.prep.close(),old.replica.close(),old.practice.close(),old.observatory.close(),old.training.close()]);}finally{await old.session.close();}}
   if(closed||at!==generation||!legacySession.available())return;
   const identity=await openBrowserIdentity(indexedDB,vaultId,win.crypto,'production');
   const session=await openProductionSession({indexedDB,identity,vaultId,baseUrl:'https://rumbo-private-sync.jose-arial.workers.dev',crypto:win.crypto,online:()=>false,fetcher:()=>{throw Error('Production network disabled');}});
   if(closed||at!==generation||!legacySession.available()){await session.close();return;}
   const bridge=attachTaskBridge({win,storage,session,deviceId:identity.deviceId,vaultId,legacySession,onStatus:report});
   // Preserve non-task assistant fields separately; never apply archival snapshots to live state.
   const archive=attachModuleArchive({win,storage,session,deviceId:identity.deviceId,legacySession,exclude:['rumbo-asistente-v1'],captureAssistantMetadata:true,onStatus:s=>{if(s.blocked)report({state:'pending',reason:'module-archive'});}});
   const organization=attachOrganizationBridge({win,storage,session,deviceId:identity.deviceId,vaultId,legacySession,onStatus:s=>{if(s.state==='pending')report(s);}});
   const evolution=attachEvolutionBridge({win,storage,session,deviceId:identity.deviceId,vaultId,legacySession,onStatus:s=>{if(s.state==='pending')report(s);}});
   const routines=attachRoutineBridge({win,storage,session,deviceId:identity.deviceId,vaultId,legacySession,onStatus:s=>{if(s.state==='pending')report(s);}});
   const history=attachHistoryBridge({win,storage,session,deviceId:identity.deviceId,legacySession,onStatus:s=>{if(s.state==='pending')report(s);}});
   const progressArgs={win,storage,session,deviceId:identity.deviceId,vaultId,legacySession,onStatus:s=>{if(s.state==='pending')report(s);}};
   const path=attachProgressBridge({...progressArgs,kind:'path'}),prep=attachProgressBridge({...progressArgs,kind:'prep'}),replica=attachProgressBridge({...progressArgs,kind:'replica'});
   const practice=attachPracticeBridge(progressArgs),observatory=attachObservatoryBridge(progressArgs),training=attachTrainingArchive(progressArgs);
   active={bridge,archive,organization,evolution,routines,history,path,prep,replica,practice,observatory,training,session};
   await bridge.capture();await organization.capture();await evolution.capture();await routines.capture();await history.capture();await path.capture();await prep.capture();await replica.capture();await practice.capture();await observatory.capture();await training.capture();await archive.capture();
  }).catch(()=>report({state:'pending',reason:'setup-or-storage'}));
  return chain;
 }
 // Reuse the active session and bridge on reconnect; never open a parallel session.
 function refresh(){
  if(closed||!active||!legacySession.available()||doc?.hidden||refreshing)return refreshing;
  const current=active,at=generation;
  refreshing=(async()=>{
   await current.bridge.capture();await current.organization.capture();await current.evolution.capture();await current.routines.capture();await current.history.capture();await current.path.capture();await current.prep.capture();await current.replica.capture();await current.practice.capture();await current.observatory.capture();await current.training.capture();await current.archive.capture();
   if(closed||active!==current||at!==generation||!legacySession.available())return;
   const status=await current.session.tick();
   if(!closed&&active===current&&at===generation&&legacySession.available()&&['synced','pending'].includes(status.state)){await current.bridge.capture();await current.organization.capture();await current.evolution.capture();await current.routines.capture();await current.history.capture();await current.path.capture();await current.prep.capture();await current.replica.capture();await current.practice.capture();await current.observatory.capture();await current.training.capture();}
  })().catch(()=>report({state:'pending',reason:'refresh'})).finally(()=>{refreshing=null;});
  return refreshing;
 }
 const timer=win.setInterval?.(refresh,30000);
 win.addEventListener('online',refresh);win.addEventListener('focus',refresh);doc?.addEventListener?.('visibilitychange',refresh);
 const unsubscribe=legacySession.subscribe(transition);
 void transition();
 return {ready:()=>chain,retry:async()=>{if(!active)return transition();await active.bridge.capture();await active.organization.capture();await active.evolution.capture();await active.routines.capture();await active.history.capture();await active.path.capture();await active.prep.capture();await active.replica.capture();await active.practice.capture();await active.observatory.capture();await active.training.capture();await active.archive.capture();},async close(){closed=true;unsubscribe();if(timer!==undefined)win.clearInterval?.(timer);win.removeEventListener('online',refresh);win.removeEventListener('focus',refresh);doc?.removeEventListener?.('visibilitychange',refresh);await transition();await refreshing;}};
}
// Local provisioning only. A configured vault cannot be silently replaced.
export async function provisionTaskDevice({indexedDB,crypto,legacySession,vaultId,code,confirmation}){
 if(!legacySession.available())throw Error('Private session required');
 if(code!==confirmation||!/^R1-[a-f0-9]{64}$/.test(code)||! /^[a-f0-9]{32}$/.test(vaultId))throw Error('Invalid recovery confirmation');
 const identity=await openBrowserIdentity(indexedDB,vaultId,crypto,'production');
 const store=createBrowserKeyStore(indexedDB,vaultId,identity.deviceId,'production');
 const fingerprint=await keyFingerprint(code,vaultId,crypto,'production');
 const existing=await store.load();
 if(existing){
  if(!existing.confirmed||existing.fingerprint!==fingerprint)throw Error('Existing key preserved');
  return {fingerprint};
 }
 const key=await transferKey(code,vaultId,crypto,'production');
 if(!legacySession.available())throw Error('Private session closed');
 await store.initialize({key,fingerprint,confirmed:true});
 return {fingerprint};
}
export function mountTaskPanel(win,doc){
 const root=doc.getElementById('copias-rumbo'),legacySession=win.RumboSession;
 if(!root||!legacySession||root.querySelector('#rumbo-task-binding'))return;
 const panel=doc.createElement('section');panel.id='rumbo-task-binding';
 const title=doc.createElement('h3'),status=doc.createElement('p'),form=doc.createElement('form');
 title.textContent='Sincronización de tareas';status.setAttribute('role','status');
 status.textContent='Vinculación local pendiente. Envío al servidor desactivado.';
 function field(label,type,max){
  const l=doc.createElement('label'),i=doc.createElement('input');
  l.textContent=label;i.type=type;i.maxLength=max;i.required=true;i.autocomplete='off';i.spellcheck=false;l.append(i);form.append(l);return i;
 }
 const vault=field('Identificador del almacén privado','text',32);
 const code=field('Código de recuperación','password',67);
 const repeat=field('Confirmar código de recuperación','password',67);
 const submit=doc.createElement('button');submit.type='submit';submit.className='button secondary';submit.textContent='Vincular localmente';
 form.append(submit);panel.append(title,status,form);root.append(panel);
 const configKey='rumbo-production-local-vault-v1';
 let configured=null,mounted=null,busy=false;
 const messages={queued:'Captura cifrada en cola local. Envío desactivado.',pending:'Captura pendiente. Original conservado.',empty:'No hay tareas guardadas.'};
 function mount(id){
  if(mounted)return;
  configured=id;vault.value=id;vault.readOnly=true;
  mounted=mountTaskCapture({win,doc,storage:win.localStorage,indexedDB:win.indexedDB,legacySession,vaultId:id,onStatus:s=>{status.textContent=messages[s.state]??'Migración pendiente.';}});
 }
 function refresh(){submit.disabled=busy||!legacySession.available();if(!legacySession.available()){code.value='';repeat.value='';}}
 legacySession.subscribe(refresh);refresh();
 try{const id=win.localStorage.getItem(configKey);if(id){if(!/^[a-f0-9]{32}$/.test(id))throw Error('Invalid configuration');mount(id);}}
 catch{status.textContent='Configuración no disponible. Original conservado.';}
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!legacySession.available())return;
  const id=vault.value.trim(),secret=code.value,confirmation=repeat.value;
  code.value='';repeat.value='';busy=true;refresh();
  try{
   if(configured&&configured!==id)throw Error('Existing configuration preserved');
   const previous=win.localStorage.getItem(configKey);
   if(previous&&previous!==id)throw Error('Existing configuration preserved');
   await provisionTaskDevice({indexedDB:win.indexedDB,crypto:win.crypto,legacySession,vaultId:id,code:secret,confirmation});
   if(!legacySession.available())throw Error('Private session closed');
   const current=win.localStorage.getItem(configKey);
   if(current&&current!==id)throw Error('Existing configuration preserved');
   win.localStorage.setItem(configKey,id);mount(id);await mounted.retry();
  }catch{status.textContent='No se pudo vincular. Comprueba los datos; la clave y el original existentes se conservan.';}
  finally{busy=false;refresh();}
 });
}
if(typeof window!=='undefined')mountTaskPanel(window,document);
