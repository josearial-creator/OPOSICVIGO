#!/usr/bin/env python3
"""Daily explicit focus: no automatic inbox fallback, no task schema changes."""
from pathlib import Path
import sys
p=Path(sys.argv[1])/"asistente.js"
s=p.read_text()
def once(a,b):
 global s
 if s.count(a)!=1: raise RuntimeError("Unexpected source: "+a[:100])
 s=s.replace(a,b,1)
once("function activeItem(){return state.priorityIds.map(id=>state.items.find(x=>x.id===id&&!x.done)).find(Boolean)||state.items.find(x=>!x.done);}","""// The daily choice is a UI preference, not a task edit or a priority mutation.
const DAILY_FOCUS='rumbo-today-focus-v1';
let focusDay=localDay(),focusChoice=null,focusOptionsSignature=null;
function readDailyFocus(){
 try{const x=JSON.parse(localStorage.getItem(DAILY_FOCUS)||'null');return x&&x.day===localDay()&&typeof x.id==='string'?x.id:null;}catch{return null;}
}
focusChoice=readDailyFocus();
function activeItem(){return focusDay===localDay()&&focusChoice?state.items.find(x=>x.id===focusChoice&&!x.done):undefined;}
function setDailyFocus(id){
 if(locked||state.timer)return;
 if(id&&!state.items.some(t=>t.id===id&&!t.done))return;
 const form=$('assistant-step-form'),previous=state.items.find(t=>t.id===form.dataset.taskId);
 if(previous&&$('assistant-step-input').value!==previous.nextStep&&!confirm('Hay un siguiente paso sin guardar. ¿Cambiar de tarea sin guardar ese cambio?')){
  $('assistant-today-choice').value=focusChoice||'';return;
 }
 focusDay=localDay();focusChoice=id||null;
 try{localStorage.setItem(DAILY_FOCUS,JSON.stringify({day:focusDay,id:focusChoice}));}catch{/* selection stays in memory */}
 $('assistant-step-details').open=false;
 renderTasks();
}
function renderDailyFocus(){
 const select=$('assistant-today-choice'),items=state.items.filter(t=>!t.done);
 const order=items.slice().reverse();
 const signature=JSON.stringify(order.map(t=>[t.id,t.text]));
 if(signature!==focusOptionsSignature){
  select.replaceChildren(option('Elegir una tarea…',''));
  order.forEach(t=>select.add(option(t.text,t.id)));
  focusOptionsSignature=signature;
 }
 const current=activeItem();
 select.value=current?.id||'';
 select.disabled=locked||!!state.timer;
}
$('assistant-today-choice').addEventListener('change',e=>setDailyFocus(e.target.value));
window.addEventListener('storage',e=>{
 if(e.key!==DAILY_FOCUS||state.timer)return;
 const form=$('assistant-step-form'),t=state.items.find(x=>x.id===form.dataset.taskId);
 if(t&&$('assistant-step-input').value!==t.nextStep)return;
 focusDay=localDay();focusChoice=readDailyFocus();renderTasks();
});""")
once("""'<p id="assistant-now-step" class="assistant-now-step"></p>',""","""'<p id="assistant-now-step" class="assistant-now-step"></p>',
'<label for="assistant-today-choice" style="display:block;margin:10px 0">Elegir o cambiar tarea de hoy<select id="assistant-today-choice" style="display:block;width:100%;margin-top:5px;min-height:44px"></select></label>',
'<details id="assistant-step-details" class="assistant-disclosure"><summary>Editar siguiente paso</summary>',""")
once("""'<p id="assistant-time-available" class="assistant-time-available" hidden></p>',""","""'</details>',
'<p id="assistant-time-available" class="assistant-time-available" hidden></p>',""")
once("  const next=activeItem(),focus=$('assistant-focus-next');","  renderDailyFocus();\n  const next=activeItem(),focus=$('assistant-focus-next');") if "  const next=activeItem(),focus=$('assistant-focus-next');" in s else once(" const next=activeItem(),focus=$('assistant-focus-next');"," renderDailyFocus();\n const next=activeItem(),focus=$('assistant-focus-next');")
once("tag.textContent=ids.length?'Prioridad elegida':'De tu bandeja';","tag.textContent='Elegida para hoy';")
once("task.textContent='Todavía no hay una tarea pendiente.';","task.textContent='¿Qué quieres hacer hoy?';")
once("tag.textContent='Sin pendiente';","tag.textContent='Sin tarea elegida';")
once("step.textContent='Anota una tarea abajo. Aparecerá aquí para que puedas empezar.';","step.textContent='Elige una tarea de la lista o crea una nueva. Las demás seguirán en tu bandeja.';")
once("  stepForm.dataset.taskId=selectedId;","  $('assistant-step-details').open=false;\n  stepForm.dataset.taskId=selectedId;")
once(" stepForm.hidden=!selected;"," stepForm.hidden=!selected;\n $('assistant-step-details').hidden=!selected;\n $('assistant-step-details').style.display=selected?'':'none';")
once("  buttons.append(linkBtn('Hecha',()=>{","  buttons.append(linkBtn('Elegir para hoy',()=>setDailyFocus(t.id)));\n  buttons.append(linkBtn('Hecha',()=>{")
once("else msg='No tienes prioridades pendientes. Puedes descansar o guardar una idea en la bandeja de entrada.';","else msg='No has elegido una tarea para hoy. Puedes elegir una de la lista, crear una nueva o descansar.';")
# Rollover only updates the UI, never the existing task data.
once("setInterval(()=>{if(state.timer&&state.timer.startedAt!==null)","setInterval(()=>{if(focusDay!==localDay()&&!state.timer){const form=$('assistant-step-form'),t=state.items.find(x=>x.id===form.dataset.taskId);if(!t||$('assistant-step-input').value===t.nextStep){focusDay=localDay();focusChoice=readDailyFocus();$('assistant-date').textContent=new Date().toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'});renderTasks();}}if(state.timer&&state.timer.startedAt!==null)")
p.write_text(s)
print("MI DIA: seleccion explicita diaria y siguiente paso plegable")
