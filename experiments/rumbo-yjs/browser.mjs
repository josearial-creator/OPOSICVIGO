import {openRuntime} from './runtime.mjs';
import {modules} from './modules.mjs';
import {importRuntime} from './import-runtime.mjs';
const $=id=>document.getElementById(id);
const status=t=>{$('status').textContent=t;};
const controls=()=>document.querySelectorAll('input,button');
for(const el of controls())el.disabled=true;
let bridge;
// Fixed synthetic key and mock origin: no real server or user credentials are used.
// The browser test harness supplies the intercepted /updates endpoint.
const metadata={version:1,algorithm:'PBKDF2-SHA256',iterations:600000,salt:Array(16).fill(42)};
async function boot(){
 const runtime=await openRuntime({name:'rumbo-yjs-browser-synthetic-v1',passphrase:'synthetic browser laboratory only',metadata,token:'synthetic-browser-token-not-production',endpoint:new URL('./updates',location.href).href,onStatus:s=>status(s==='verified'?'Sincronización verificada':s==='pending'?'Cambios locales; sincronización pendiente':'Sincronizando…')});
 // Explicitly synthetic fixture; never access production localStorage keys.
 if(new URLSearchParams(location.search).get('seed')==='synthetic'&&runtime.doc.getMap('migration:initial').get('completed')!==true){
  const fixture={
   'rumbo-asistente-v1':JSON.stringify({items:[{id:'legacy-task',text:'Tarea anterior migrada',done:false}],sessions:[]}),
   'rumbo-evolucion-v1':JSON.stringify({version:1,draft:null,real:[{id:'legacy-diary',date:'2026-01-01',context:'Anotación anterior migrada',response:'',felt:'',improve:''}],sessions:[],goals:[]})
  };
  await importRuntime(runtime,{getItem:k=>fixture[k]??null},{initialAuthority:true});
 }
 bridge=modules(runtime);
 function render(){
  const data=bridge.snapshot();
  $('tasks').replaceChildren(...data.tasks.map(t=>{const li=document.createElement('li'),label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=t.done;check.addEventListener('change',async()=>{try{await bridge.adapters.tasks.edit(t.id,{done:check.checked});status('Guardado local confirmado');}catch(e){status(e.message);}});label.append(check,document.createTextNode(t.text));li.append(label);return li;}));
  $('entries').replaceChildren(...data.evolution.data.real.map(r=>{const li=document.createElement('li');li.textContent=r.context;return li;}));
 }
 bridge.subscribe(render);render();
 $('task-form').addEventListener('submit',async e=>{e.preventDefault();const field=$('task');try{await bridge.adapters.tasks.add({id:crypto.randomUUID(),text:field.value,done:false});field.value='';status('Guardado local confirmado');}catch(e){status(e.message);}});
 $('diary-form').addEventListener('submit',async e=>{e.preventDefault();const field=$('diary');try{await bridge.adapters.evolution.add('real',{id:crypto.randomUUID(),date:new Date().toISOString(),context:field.value,response:'',felt:'',improve:''});field.value='';status('Guardado local confirmado');}catch(e){status(e.message);}});
 $('close').addEventListener('click',async()=>{for(const el of controls())el.disabled=true;try{await bridge.close();status('Laboratorio cerrado');}catch(e){status(e.message);}});
 for(const el of controls())el.disabled=false;
 status('Laboratorio abierto');
}
boot().catch(e=>status('No se abrió el laboratorio: '+e.message));
