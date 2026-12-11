/* Rumbo · dashboard composition. Reuse mounted nodes and authenticated readers. */
(()=>{
'use strict';
const KEY='rumbo-home-layout-v1';
const DEFAULT=['focus','agenda','external','shortcuts','organize','inbox','review'];
const OPTIONAL=DEFAULT.filter(x=>x!=='focus');
function normalize(v){
 const order=Array.isArray(v?.order)?[...new Set(v.order.filter(x=>DEFAULT.includes(x)))]:[];
 return {order:[...order,...DEFAULT.filter(x=>!order.includes(x))],hidden:Array.isArray(v?.hidden)?[...new Set(v.hidden.filter(x=>[...OPTIONAL,'routines'].includes(x)))]:[]};
}
function day(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function weekly(snapshot,now=new Date()){
 const end=day(now),startDate=new Date(now);startDate.setHours(12,0,0,0);startDate.setDate(startDate.getDate()-6);
 const start=day(startDate),sessions=Array.isArray(snapshot?.sessions)?snapshot.sessions:[],items=Array.isArray(snapshot?.items)?snapshot.items:[];
 const rows=sessions.filter(s=>typeof s.date==='string'&&s.date>=start&&s.date<=end&&Number.isFinite(s.seconds)&&s.seconds>=0);
 const total=rows.reduce((n,s)=>n+s.seconds,0),study=rows.filter(s=>s.area==='Estudio y oposiciones').reduce((n,s)=>n+s.seconds,0);
 const completed=items.filter(t=>{if(!t.done||typeof t.doneAt!=='string')return false;const d=new Date(t.doneAt);if(!Number.isFinite(d.getTime()))return false;const k=day(d);return k>=start&&k<=end;}).length;
 return {minutes:Math.floor(total/60),studyMinutes:Math.floor(study/60),completed,days:new Set(rows.map(s=>s.date)).size};
}
if(typeof module!=='undefined'&&module.exports){module.exports={normalize,weekly};return;}
const $=id=>document.getElementById(id);
const make=(tag,cls,label)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(label!==undefined)e.textContent=label;return e;};
const go=id=>{if(!window.RumboNavigation?.go(id))location.hash='#'+id;};
function init(){
 const home=$('mi-dia'),body=home?.querySelector('.assistant-body'),settings=document.querySelector('#rumbo-settings-dialog .rumbo-settings-body');
 if(!body||!settings||$('rumbo-dashboard-controls'))return;
 const blocks=new Map();
 function add(key,label,node){if(node&&node.parentNode===body)blocks.set(key,{label,node});}
 const agenda=body.querySelector('.weekly-agenda');
 add('focus','Mi prioridad',body.querySelector('.assistant-now-card'));
 add('agenda','Agenda de siete días',agenda);
 const external=make('section','assistant-card rumbo-dashboard-card');
 external.innerHTML='<h3>Tareas de Anytype</h3><p data-dash-any-status role="status"></p><ul data-dash-any-list></ul><button class="button secondary" type="button" data-dash-any-open>Ver todas en Productividad</button>';
 body.append(external);add('external','Tareas de Anytype',external);
 external.querySelector('[data-dash-any-open]').onclick=()=>go('productividad');
 add('shortcuts','Acciones rápidas',body.querySelector('.assistant-quick-actions'));
 add('organize','Crear y organizar tareas',body.querySelector('.assistant-today-grid'));
 add('inbox','Bandeja de entrada',body.querySelector('.assistant-inbox-details'));
 const review=make('section','assistant-card rumbo-dashboard-card');
 review.innerHTML='<h3>Mis últimos 7 días</h3><p class="rumbo-dash-muted">Datos registrados en Rumbo, no una valoración de tu rendimiento.</p><div class="rumbo-dash-metrics" data-dash-review></div><button type="button" class="button secondary" data-dash-productivity>Ver productividad</button>';
 review.querySelector('[data-dash-productivity]').onclick=()=>go('productividad');
 body.append(review);add('review','Revisión semanal',review);
 const routines=home.querySelector('.routine-panel');
 const controls=make('section','rumbo-settings-group');controls.id='rumbo-dashboard-controls';
 controls.innerHTML='<h3>Personalizar Mi día</h3><p class="rumbo-dash-muted">Elige las tarjetas y su orden. La prioridad permanece disponible.</p><div data-dash-layout></div><button type="button" class="button secondary" data-dash-reset>Restablecer diseño</button><p role="status" data-dash-layout-status></p>';
 const appearance=$('rumbo-appearance-heading')?.closest('section');
 if(appearance)appearance.after(controls);else settings.prepend(controls);
 const config=controls.querySelector('[data-dash-layout]'),status=controls.querySelector('[data-dash-layout-status]');
 let layout;
 function load(){try{return normalize(JSON.parse(localStorage.getItem(KEY)||'null'));}catch{return normalize(null);}}
 layout=load();
 function save(){try{localStorage.setItem(KEY,JSON.stringify(layout));status.textContent='Diseño guardado en este dispositivo.';}catch{status.textContent='Diseño aplicado; no se pudo recordar la preferencia.';}}
 function visibility(){
  for(const [key,{node}] of blocks)node.classList.toggle('rumbo-dash-hidden',layout.hidden.includes(key));
  routines?.classList.toggle('rumbo-dash-hidden',layout.hidden.includes('routines'));
 }
 function arrange(){
  // Move the existing nodes, preserving all handlers and unsaved form state.
  // Never clone or recreate existing modules.
  for(const key of layout.order){const item=blocks.get(key);if(item)body.append(item.node);}
  visibility();
 }
 function renderConfig(focusKey,action){
  config.replaceChildren();
  const order=layout.order.filter(k=>blocks.has(k));
  order.forEach((key,i)=>{
   const row=make('div','rumbo-dash-layout-row'),label=make('label','rumbo-dash-layout-label'),input=make('input');
   input.type='checkbox';input.checked=!layout.hidden.includes(key);input.disabled=key==='focus';
   label.append(input,make('span','',blocks.get(key).label));row.append(label);
   input.onchange=()=>{layout.hidden=layout.hidden.filter(x=>x!==key);if(!input.checked)layout.hidden.push(key);visibility();save();};
   for(const [delta,text] of [[-1,'↑'],[1,'↓']]){
    const b=make('button','rumbo-dash-move',text);b.type='button';b.dataset.layoutKey=key;b.dataset.layoutAction=String(delta);
    b.setAttribute('aria-label',(delta<0?'Subir ':'Bajar ')+blocks.get(key).label);b.disabled=i+delta<0||i+delta>=order.length;
    b.onclick=()=>{const j=layout.order.indexOf(key),k=layout.order.indexOf(order[i+delta]);[layout.order[j],layout.order[k]]=[layout.order[k],layout.order[j]];arrange();save();renderConfig(key,String(delta));};row.append(b);
   }
   config.append(row);
  });
  if(routines){const row=make('label','rumbo-dash-layout-label rumbo-dash-layout-row'),input=make('input');input.type='checkbox';input.checked=!layout.hidden.includes('routines');row.append(input,make('span','','Rutinas y pausa consciente'));input.onchange=()=>{layout.hidden=layout.hidden.filter(x=>x!=='routines');if(!input.checked)layout.hidden.push('routines');visibility();save();};config.append(row);}
  if(focusKey)Array.from(config.querySelectorAll('button')).find(b=>b.dataset.layoutKey===focusKey&&b.dataset.layoutAction===action&&!b.disabled)?.focus();
 }
 controls.querySelector('[data-dash-reset]').onclick=()=>{layout=normalize(null);arrange();save();renderConfig();};
 arrange();renderConfig();
 window.addEventListener('storage',e=>{if(e.key===KEY){layout=load();arrange();renderConfig();}});
 function renderAny(){
  const output=external.querySelector('[data-dash-any-list]'),state=external.querySelector('[data-dash-any-status]');
  output.replaceChildren();
  // Only the existing modern authenticated in-memory snapshot; never fetch or store another copy.
  const source=window.RumboModernIntegrations;
  const item=source?.available()?source.get('anytype'):null;
  if(!Array.isArray(item?.value?.tareas)){state.textContent=item?.error?'No se pudo consultar Anytype.':'Pendiente de sincronización. Consulta el módulo completo si lo necesitas.';return;}
  const tasks=item.value.tareas.filter(t=>t?.activa===true&&typeof t.titulo==='string');
  const today=day(),due=t=>{if(typeof t.fecha_vencimiento!=='string')return '';const value=t.fecha_vencimiento;if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;const d=new Date(value);return Number.isFinite(d.getTime())?day(d):'';};
  const important=tasks.filter(t=>t.estado==='hoy'||(due(t)&&due(t)<=today));
  const shown=important.slice(0,5);
  state.textContent=tasks.length+' tareas activas · '+important.length+' para hoy o vencidas'+(important.length>5?' · mostrando 5':'')+'. Solo lectura.';
  shown.forEach(t=>{const li=make('li','',t.titulo);const d=due(t);if(d)li.append(make('small','rumbo-dash-muted',' · '+d.split('-').reverse().join('/')));output.append(li);});
  if(!shown.length)output.append(make('li','rumbo-dash-muted','No hay tareas marcadas para hoy ni vencidas.'));
 }
 function renderReview(){
  const grid=review.querySelector('[data-dash-review]');grid.replaceChildren();
  const snapshot=window.RumboAssistant?.getSnapshot?.();
  if(!snapshot){grid.append(make('p','','No hay datos disponibles.'));return;}
  const x=weekly(snapshot);
  const duration=m=>Math.floor(m/60)+' h '+(m%60)+' min';
  for(const [label,value] of [['Tiempo registrado',duration(x.minutes)],['Estudio',duration(x.studyMinutes)],['Tareas completadas',String(x.completed)],['Días con registro',x.days+'/7']]){
   const cell=make('div','rumbo-dash-metric');cell.append(make('strong','',value),make('span','',label));grid.append(cell);
  }
 }
 for(const evt of ['rumbo:assistant-changed','rumbo:assistant-reconciled'])window.addEventListener(evt,renderReview);
 window.addEventListener('rumbo:integrations-state',renderAny);
 window.RumboSession?.subscribe(()=>renderAny());
 window.addEventListener('pagehide',()=>external.querySelector('[data-dash-any-list]').replaceChildren());
 window.addEventListener('pageshow',()=>{renderAny();renderReview();});
 renderAny();renderReview();
 // Global capture: create a task through the existing guarded API; for other
 // types open their original editor. Do not copy drafts or bypass confirmations.
 const trigger=make('button','button secondary rumbo-dash-capture','+ Captura rápida');trigger.type='button';
 const header=home.querySelector('.assistant-head');
 if(header)header.append(trigger);else home.prepend(trigger);
 const dialog=make('dialog','rumbo-settings-dialog rumbo-dash-dialog');dialog.id='rumbo-capture-dialog';dialog.setAttribute('aria-labelledby','rumbo-capture-heading');
 dialog.innerHTML='<div class="rumbo-settings-head"><h2 id="rumbo-capture-heading">Captura rápida</h2><button class="rumbo-settings-close" type="button" data-capture-close aria-label="Cerrar">×</button></div><div class="rumbo-settings-body"><form data-capture-task><label>Crear tarea<input name="title" maxlength="1000" required placeholder="¿Qué necesitas recordar?"></label><button class="button primary" type="submit">Guardar tarea</button><p role="status" data-capture-status></p></form><div class="rumbo-dash-capture-links"><button class="button secondary" type="button" data-capture-note>Escribir una nota o idea</button><a class="button secondary" href="https://calendar.google.com/calendar/u/0/r" target="_blank" rel="noopener noreferrer">Abrir Google Calendar para crear una cita</a><button class="button secondary" type="button" data-capture-study>Ir a apuntes de estudio</button></div></div>';
 document.body.append(dialog);
 trigger.onclick=()=>{dialog.showModal();dialog.querySelector('input').focus();};
 dialog.querySelector('[data-capture-close]').onclick=()=>dialog.close();
 dialog.querySelector('[data-capture-note]').onclick=()=>{dialog.close();go('mi-espacio');};
 dialog.querySelector('[data-capture-study]').onclick=()=>{dialog.close();go('apuntes-estudio');};
 dialog.querySelector('[data-capture-task]').onsubmit=e=>{
  e.preventDefault();const field=e.currentTarget.elements.title,value=field.value.trim(),out=dialog.querySelector('[data-capture-status]');
  if(!value)return;
  if(window.RumboAssistant?.addTask?.(value)){field.value='';out.textContent='Tarea guardada en la bandeja de Rumbo. La sincronización sigue su ciclo habitual.';}
  else out.textContent='No se pudo guardar. El texto sigue en el formulario.';
 };
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
