(() => {
'use strict';
const KEY='rumbo-evolucion-v1', root=document.getElementById('mi-evolucion');
const skills=[
 ['Atención y concentración','Identifica el tema central','Responde sin desviarse'],
 ['Escucha activa','Resume lo que expresa la otra persona','Pide aclaraciones sin suponer'],
 ['Control de impulsividad','Evita ataques o decisiones precipitadas','Propone una pausa o un límite respetuoso'],
 ['Reflexión antes de responder','Distingue hechos de interpretaciones','Considera consecuencias antes de proponer'],
 ['Regulación emocional y calma','Expresa una estrategia concreta de regulación','Mantiene un lenguaje respetuoso'],
 ['Comunicación bajo presión','Explica su postura con claridad','Propone un siguiente paso viable'],
 ['Motivación y perseverancia','Define un paso pequeño y concreto','Prevé cómo continuar ante un obstáculo'],
 ['Flexibilidad cognitiva','Contempla otra perspectiva','Ofrece una alternativa razonable']
];
const prompts={laboral:['Un compañero dice: «Este trabajo tiene errores». Escucha y pide un ejemplo antes de responder.','Tu responsable critica tu trabajo delante del equipo y pide una solución inmediata. ¿Qué responderías?','Un cliente te interrumpe, tu responsable exige rapidez y hay un error que debes reconocer. Negocia el siguiente paso.'],familiar:['Un familiar dice que no le escuchas. Resume su preocupación y pregunta qué necesita.','Un familiar te reprocha que nunca ayudas y te exige una respuesta ahora. Expresa tu postura y acuerda un paso.','Dos familiares te piden cosas incompatibles mientras te critican. Escucha ambas perspectivas y establece un límite.'],cotidiano:['Alguien se cuela en una fila. Describe lo ocurrido y formula una petición respetuosa.','Te cancelan una cita importante y la persona que te atiende tiene prisa. Explica qué necesitas y plantea opciones.','Tras varias gestiones fallidas, te deniegan una solución y alguien te interrumpe. Mantén el foco y negocia una alternativa.']};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=()=>crypto.randomUUID();
const initial=()=>({version:1,sessions:[{id:'sesion-inicial-aportada',date:null,seconds:null,completed:true,source:'aportada',exercises:[78,70,84].map((score,i)=>({id:'inicial-'+i,title:['Primera respuesta ante una crítica','Segunda respuesta bajo presión','Tercera respuesta tras practicar una pausa'][i],score,skills:{},reportedNervousness:i?7:null,before:{nerviosismo:null},after:{nerviosismo:null},response:null,source:'estimación aportada',note:i===2?'Mejoraste la calidad de la respuesta durante la simulación aunque el nerviosismo declarado permaneció en 7/10.':''}))}],real:[],goals:[{id:'objetivo-inicial',text:'Escuchar, detenerme brevemente, analizar y responder con claridad, incluso cuando sienta nerviosismo.',done:false}],draft:null});
function validCopy(d){
 const text=x=>typeof x==='string', num=x=>Number.isFinite(x), emotions=x=>x&&typeof x==='object'&&Object.values(x).every(v=>v===null||(num(v)&&v>=0&&v<=10));
 const exercise=e=>e&&text(e.id)&&text(e.title)&&num(e.score)&&e.score>=0&&e.score<=100&&e.skills&&Object.entries(e.skills).every(([k,v])=>/^[0-7]$/.test(k)&&num(v)&&v>=0&&v<=100)&&emotions(e.before)&&emotions(e.after);
 const session=s=>s&&text(s.id)&&(s.date===null||text(s.date)&&Number.isFinite(Date.parse(s.date)))&&(s.seconds===null||num(s.seconds)&&s.seconds>=0)&&typeof s.completed==='boolean'&&Array.isArray(s.exercises)&&s.exercises.every(exercise);
 const draft=d?.draft;
 return d?.version===1&&Array.isArray(d.sessions)&&d.sessions.every(session)&&Array.isArray(d.real)&&d.real.every(r=>r&&['id','context','response','felt','improve'].every(k=>text(r[k]))&&Number.isFinite(Date.parse(r.date)))&&Array.isArray(d.goals)&&d.goals.every(g=>g&&text(g.id)&&text(g.text)&&typeof g.done==='boolean')&&(!draft||(text(draft.id)&&Number.isFinite(Date.parse(draft.date))&&num(draft.seconds)&&draft.seconds>=0&&num(draft.target)&&draft.target>=600&&draft.target<=900&&Number.isInteger(draft.skill)&&draft.skill>=0&&draft.skill<8&&['laboral','familiar','cotidiano'].includes(draft.context)&&[1,2,3].includes(draft.level)&&['before','response','review','feedback'].includes(draft.step)&&draft.form&&typeof draft.form==='object'&&Array.isArray(draft.exercises)&&draft.exercises.every(exercise)&&(draft.step!=='feedback'||draft.exercises.length>0)));
}
let data, storageError=false, broken=false, period='day';
try {const raw=localStorage.getItem(KEY);data=raw?JSON.parse(raw):initial();if(!validCopy(data))throw Error();} catch(e){data=initial();broken=true;}
function persist(){if(broken)return false;try{localStorage.setItem(KEY,JSON.stringify(data));window.dispatchEvent(new Event('rumbo:evolution-changed'));storageError=false;return true;}catch(e){storageError=true;return false;}}
if(!broken)persist();
const $=s=>root.querySelector(s);
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
function historyFor(k){return data.sessions.filter(s=>s.completed&&s.date&&s.source!=='aportada').map(s=>({session:s,value:avg(s.exercises.map(e=>e.skills[k]).filter(Number.isFinite))})).filter(x=>x.value!==null).sort((a,b)=>a.session.date.localeCompare(b.session.date));}
function trend(k){const h=historyFor(k);if(h.length<6)return null;return avg(h.slice(-3).map(x=>x.value))-avg(h.slice(-6,-3).map(x=>x.value));}
function level(k){const t=trend(k), h=historyFor(k);if(h.length<3)return 1;const recent=h.slice(-3).map(x=>x.value);if(recent.every(v=>v<50))return 1;if(t!==null&&t>=5&&recent.every(v=>v>=80))return 3;if(recent.every(v=>v>=65))return 2;return 1;}
function notice(msg){const el=$('#ev-message');if(el)el.textContent=msg;}
function refreshDiary(){const el=$('#ev-diary-history');if(el)el.innerHTML=renderDiaryByDate(data.real);}
function emotional(prefix){return `<fieldset class="ev-emotions"><legend>${prefix==='before'?'Antes':'Después'} del ejercicio · autoinforme</legend>${['nerviosismo','motivación','calma','concentración','dificultad'].map(k=>`<label>${k} (0–10)<input name="${prefix}-${k}" type="number" min="0" max="10" step="1" placeholder="Sin registrar"></label>`).join('')}</fieldset>`;}
function emotions(form,p){return Object.fromEntries(['nerviosismo','motivación','calma','concentración','dificultad'].map(k=>{const v=form.elements[p+'-'+k].value;return[k,v===''?null:Number(v)];}));}
function bucket(date){const d=new Date(date),day=new Date(d.getFullYear(),d.getMonth(),d.getDate());if(period==='month')return `${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}`;if(period==='week')day.setDate(day.getDate()-((day.getDay()+6)%7));return `${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`;}
function chart(k){const groups=new Map();historyFor(k).forEach(x=>{const b=bucket(x.session.date);groups.set(b,[...(groups.get(b)||[]),x.value]);});const points=[...groups].map(([date,v])=>({date,value:avg(v)}));if(!points.length)return '<p class="ev-muted">Sin evaluaciones de esta habilidad.</p>';const shown=points.slice(-12), coords=shown.map((p,i)=>`${30+(shown.length===1?0:i*270/(shown.length-1))},${110-p.value}`);return `<svg viewBox="0 0 330 145" role="img" aria-label="${esc(skills[k][0])}: ${esc(shown.map(p=>p.date+': '+p.value.toFixed(0)).join('; '))}"><text x="0" y="15">100</text><text x="10" y="112">0</text><path d="M30 10V110H310" fill="none" stroke="#dce5ef"/><polyline points="${coords.join(' ')}" fill="none" stroke="#185bad" stroke-width="3"/>${coords.map((p,i)=>`<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="4" fill="#185bad"><title>${shown[i].date}: ${shown[i].value.toFixed(0)}</title></circle>`).join('')}</svg><p class="ev-muted">${esc(shown[0].date)} → ${esc(shown.at(-1).date)} · medias ${period==='day'?'diarias':period==='week'?'semanales (lunes)':'mensuales'}</p>`;}
function renderDiaryByDate(records){
 const groups=new Map();
 const dayFormat=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',weekday:'long',year:'numeric',month:'long',day:'numeric'});
 const timeFormat=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit'});
 for(const r of [...records].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))){
  const date=new Date(r.date),day=dayFormat.format(date);
  if(!groups.has(day))groups.set(day,[]);
  groups.get(day).push(r);
 }
 if(!groups.size)return '<p>No hay situaciones registradas todavía.</p>';
 return '<h4>Historial por fecha · '+records.length+' registros</h4>'+[...groups].map(([day,entries],i)=>`<details ${i===0?'open':''}><summary><strong>${esc(day)}</strong> · ${entries.length} registro(s)</summary>${entries.map(r=>`<details><summary>${esc(timeFormat.format(new Date(r.date)))} · ${!r.response&&!r.felt&&!r.improve?'Apunte rápido · ':''}${esc(r.context.slice(0,90))}</summary><p>Situación: ${esc(r.context)}</p><p>Respuesta: ${esc(r.response)}</p><p>Sentí: ${esc(r.felt)}</p><p>Para mejorar: ${esc(r.improve)}</p></details>`).join('')}</details>`).join('');
}
function render(){
const complete=data.sessions.filter(s=>s.completed),seconds=data.sessions.reduce((s,x)=>s+(x.seconds||0),0);
root.innerHTML=`<div class="panel-head"><div><div class="eyebrow">PRÁCTICA PERSONAL · PRIMERAS DOS SEMANAS</div><h2>Mi evolución</h2><p>Escucha. Haz una pausa. Analiza. Responde.</p></div><a class="button secondary" href="#ev-training">Entrenar</a></div><div class="ev-body">
<p class="note">Modo manual por defecto. Puedes conectar Gemini mediante un backend privado gratuito; solo se indicará una evaluación de IA tras recibir una respuesta real. Los guiones y la revisión manual funcionan sin IA. Las puntuaciones son estimaciones de entrenamiento, no mediciones clínicas. Las emociones declaradas no suman ni restan puntos.</p>
<p id="ev-message" role="status" aria-live="polite">${broken?'No se pudo leer el historial guardado. No se sobrescribirá: exporta el almacenamiento original antes de continuar.':storageError?'No se pudo guardar. Exporta tus datos antes de cerrar.':'Guardado local. Consulta el estado de la copia cifrada más abajo.'}</p>
<div class="ev-metrics"><article><strong>${complete.length}</strong><span>sesiones completadas</span></article><article><strong>${Math.floor(seconds/60)} min</strong><span>tiempo registrado</span></article><article><strong>${data.sessions.flatMap(s=>s.exercises).length}</strong><span>ejercicios registrados</span></article><article><strong>${data.goals.filter(g=>g.done).length}</strong><span>objetivos logrados</span></article></div>
${window.RumboWeekly?.html(data,skills)||''}
<p class="ev-muted">La sesión aportada no incluye fecha, duración, respuestas ni desglose por habilidad. No cuenta en tendencias ni en el tiempo registrado. Las sesiones de menos de 10 minutos se guardan como parciales.</p>
<div class="ev-toolbar"><label>Agrupación <select id="ev-period"><option value="day">Diaria</option><option value="week">Semanal</option><option value="month">Mensual</option></select></label><button class="button secondary" id="ev-export">Exportar historial completo</button><label>Restaurar copia de Mi evolución<input id="ev-import" type="file" accept="application/json,.json"></label></div>
<div class="ev-grid">${skills.map((s,k)=>{const h=historyFor(k),t=trend(k);return `<article class="ev-card"><h3>${s[0]}</h3><strong class="ev-score">${h.length?h.at(-1).value.toFixed(0)+'/100':'—'}</strong><p>${t===null?'Tendencia pendiente: hacen falta 6 sesiones evaluadas.':`Últimas 3 frente a 3 anteriores: ${t>=0?'+':''}${t.toFixed(1)} puntos.`}</p>${chart(k)}<small>Nivel de práctica: ${level(k)}/3 · ${h.length} sesiones evaluadas</small></article>`;}).join('')}</div>
<h3>Habilidades para practicar</h3><p>${(()=>{const ranked=skills.map((s,k)=>({name:s[0],value:avg(historyFor(k).slice(-3).map(x=>x.value))})).filter(x=>x.value!==null).sort((a,b)=>a.value-b.value);return ranked.length?ranked.slice(0,3).map(x=>esc(x.name)+' ('+x.value.toFixed(0)+'/100, media de hasta 3 sesiones)').join(' · '):'Aún no hay desglose por habilidad. Empieza con escucha activa y reflexión antes de responder.';})()}</p>
<section id="ev-training"><h3>Entrenador guiado</h3><p>Sesiones de 10–15 minutos. Dedica 2 minutos a observar y respirar, 6–9 a responder y revisar, y 2–4 a repetir con una alternativa. Puedes terminar antes y conservar una sesión parcial.</p><div id="ev-coach"></div></section>
<section><h3>Objetivos y logros</h3><div id="ev-goals">${data.goals.map(g=>`<label class="ev-goal"><input type="checkbox" data-goal="${esc(g.id)}" ${g.done?'checked':''}>${esc(g.text)} ${g.done?'· Logrado':''}</label>`).join('')}</div><form id="ev-goal-form" class="ev-toolbar"><label>Nuevo objetivo<input name="goal" required maxlength="300" placeholder="Un paso pequeño y concreto"></label><button class="button secondary">Añadir objetivo</button></form><p>Logros de práctica: ${complete.filter(s=>s.source!=='aportada').length>=1?'Primera sesión de 10 minutos completada.':'Completa tu primera sesión de 10 minutos.'} ${complete.filter(s=>s.source!=='aportada').length>=6?'Ya puedes comparar tendencias si evaluaste la misma habilidad.':''}</p></section>
<section id="ev-diary"><h3>Diario</h3><p><a class="button secondary" href="#historial-rumbo">Ver historial recuperado y mis reflexiones anteriores</a></p><p>Para registrar algo rápidamente basta una frase. Puedes usar el formulario detallado más abajo si lo necesitas.</p><form id="ev-quick-form" class="ev-toolbar"><label class="ev-quick-field">Apunte rápido<textarea name="quick" required maxlength="800" rows="2" placeholder="¿Qué ha ocurrido? Escribe una frase y continúa con tu día."></textarea></label><button class="button primary" type="submit">Guardar apunte</button><p id="ev-quick-status" role="status" aria-live="polite"></p></form><h4>Registro detallado · opcional</h4><p>Registra situaciones reales: qué ocurrió, cómo respondiste, qué sentiste y qué te gustaría practicar.</p><form id="ev-real-form" class="ev-grid">${[['context','¿Qué ocurrió?'],['response','¿Cómo respondiste?'],['felt','¿Qué sentiste? (autoinforme)'],['improve','¿Qué podrías mejorar?']].map(([n,l])=>`<label>${l}<textarea name="${n}" required maxlength="6000" rows="3"></textarea></label>`).join('')}<button class="button primary" type="submit">Guardar situación</button><p id="ev-real-status" role="status" aria-live="polite"></p></form><div id="ev-diary-history">${renderDiaryByDate(data.real)}</div></section>
<section><h3>Historial de sesiones y respuestas</h3>${[...data.sessions].reverse().map(s=>`<details><summary>${s.date?esc(new Date(s.date).toLocaleString('es-ES')):'Sesión inicial aportada · fecha no registrada'} · ${s.completed?'Completada':'Parcial'} · ${s.exercises.length} ejercicios${s.seconds===null?' · duración no registrada':' · '+Math.floor(s.seconds/60)+' min'}</summary>${s.exercises.map(e=>`<article class="ev-history"><h4>${esc(e.title)} · ${e.score}/100</h4><p>${esc(e.source||'Evaluación manual por criterios')}</p><p>Respuesta: ${esc(e.response??'No aportada')}</p><p>${e.source==='estimación aportada'?'Nerviosismo aportado (momento no especificado): '+(e.reportedNervousness===null?'No registrado':e.reportedNervousness+'/10'):esc('Antes: '+emotionText(e.before))}</p><p>Después: ${esc(emotionText(e.after))}</p>${Object.entries(e.skills).map(([k,v])=>`<p>${esc(skills[k][0])}: ${v}/100</p>`).join('')}${[['Aspectos positivos',e.positive],['Aspectos mejorables',e.improve],['Respuesta alternativa',e.alternative],['Ejercicio para mejorar',e.practice],['Observación',e.note]].filter(x=>x[1]).map(([l,v])=>`<p><strong>${l}:</strong> ${esc(v)}</p>`).join('')}</article>`).join('')}${s.pending?'<p>Ejercicio sin finalizar (conservado): '+esc(JSON.stringify(s.pending))+'</p>':''}</details>`).join('')}</section></div>`;
$('#ev-period').value=period;$('#ev-period').onchange=e=>{period=e.target.value;render();};
$('#ev-export').onclick=()=>{const raw=broken?localStorage.getItem(KEY):JSON.stringify(data,null,2);const url=URL.createObjectURL(new Blob([raw||''],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='rumbo-mi-evolucion.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
$('#ev-import').onchange=async e=>{const file=e.target.files[0];if(!file||broken)return;try{if(file.size>10000000)throw Error('La copia supera 10 MB');const incoming=JSON.parse(await file.text());if(!validCopy(incoming))throw Error('Formato de copia incompatible');const merge=(old,items)=>[...old,...items.filter(x=>!old.some(y=>y.id===x.id))];data.sessions=merge(data.sessions,incoming.sessions);data.real=merge(data.real,incoming.real);data.goals=merge(data.goals,incoming.goals);if(!data.draft&&incoming.draft)data.draft={...incoming.draft,lastTick:Date.now()};persist();render();notice('Copia incorporada sin reemplazar registros existentes con el mismo identificador. '+(storageError?'No se pudo guardar; exporta antes de cerrar.':'Guardada en este navegador.'));}catch(err){notice('No se pudo restaurar: '+err.message);}e.target.value='';};
$('#ev-goal-form').onsubmit=e=>{e.preventDefault();if(broken)return;data.goals.push({id:id(),text:e.target.elements.goal.value,done:false});persist();render();};
root.querySelectorAll('[data-goal]').forEach(el=>el.onchange=()=>{if(broken)return;const goal=data.goals.find(g=>g.id===el.dataset.goal);goal.done=el.checked;goal.updatedAt=new Date().toISOString();persist();render();});
$('#ev-quick-form').onsubmit=e=>{
 e.preventDefault();
 const say=message=>{$('#ev-quick-status').textContent=message;notice(message);};
 if(broken){say('El historial local no se puede leer. Tu apunte sigue en el formulario. Exporta el almacenamiento original antes de continuar.');return;}
 try{
  const context=String(new FormData(e.currentTarget).get('quick')||'').trim();
  if(!context){say('Escribe primero un apunte.');return;}
  data.real.push({id:id(),date:new Date().toISOString(),context,response:'',felt:'',improve:''});
  if(!persist()){data.real.pop();say('No se pudo guardar en el navegador. Conserva tu texto y cópialo antes de cerrar.');return;}
  e.currentTarget.reset();refreshDiary();
  say('Apunte guardado en este navegador. Total: '+data.real.length+'. La sincronización cifrada se confirma por separado.');
 }catch(err){say('No se pudo completar el guardado. Revisa el historial antes de repetirlo. '+err.message);}
};
$('#ev-real-form').onsubmit=e=>{
 e.preventDefault();
 const say=message=>{$('#ev-real-status').textContent=message;notice(message);};
 if(broken){say('El almacenamiento anterior no se puede leer. Tu texto sigue en el formulario. Exporta el historial original antes de continuar.');return;}
 try{
  const fields=Object.fromEntries(new FormData(e.currentTarget));
  if(!['context','response','felt','improve'].every(k=>typeof fields[k]==='string'&&fields[k].trim())){say('Completa las cuatro casillas.');return;}
  const entry={id:id(),date:new Date().toISOString(),...fields};
  data.real.push(entry);
  if(!persist()){data.real.pop();say('No se pudo guardar en el navegador. Tu texto sigue en las cuatro casillas; cópialo antes de cerrar.');return;}
  e.currentTarget.reset();refreshDiary();
  say('Situación guardada en este navegador. Total: '+data.real.length+'. La sincronización cifrada se confirma por separado.');
 }catch(err){say('No se pudo completar el guardado. Revisa el historial antes de repetirlo. '+err.message);}
};
coach();
}
function emotionText(v){return Object.entries(v||{}).map(([k,x])=>k+': '+(x===null?'No registrado':x+'/10')).join(' · ');}
function flushTime(){const d=data.draft;if(!d)return;const now=Date.now();d.seconds+=(Math.min(20,Math.max(0,(now-d.lastTick)/1000)));d.lastTick=now;}
function coach(){const box=$('#ev-coach'),d=data.draft;
if(!d){box.innerHTML=`<form id="ev-start" class="ev-toolbar"><label>Habilidad<select name="skill">${skills.map((s,k)=>`<option value="${k}">${s[0]}</option>`).join('')}</select></label><label>Situación<select name="context"><option value="laboral">Laboral</option><option value="familiar">Familiar</option><option value="cotidiano">Cotidiana</option></select></label><label>Duración<select name="minutes"><option value="10">10 minutos</option><option value="15">15 minutos</option></select></label><button class="button primary" ${broken?'disabled':''}>Empezar sesión</button></form>`;$('#ev-start').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),k=Number(f.get('skill'));data.draft={id:id(),date:new Date().toISOString(),seconds:0,lastTick:Date.now(),target:Number(f.get('minutes'))*60,skill:k,context:f.get('context'),level:level(k),exercises:[],step:'before',form:{}};persist();coach();};window.RumboAI?.mount(box,null,skills,'');return;}
box.innerHTML=`<div class="ev-toolbar"><strong>${skills[d.skill][0]} · Nivel ${d.level}/3</strong><span id="ev-timer"></span><button type="button" class="button secondary" id="ev-end">Terminar y guardar sesión</button></div><p>Reto ${d.exercises.length+1}: ${esc(d.followup||prompts[d.context][d.level-1])}</p><p class="ev-muted">${d.level===1?'Apoyo: relee, resume lo que has entendido y utiliza «Necesito un momento para pensarlo».':'Haz una pausa y separa hechos, necesidades y propuestas.'} La pausa y las emociones solo se conocen si tú las declaras.</p><form id="ev-exercise">${d.step==='before'?emotional('before')+'<button class="button primary">Registrar e ir a la respuesta</button>':d.step==='response'?`<label>Tu respuesta<textarea name="response" rows="5" maxlength="12000" required></textarea></label><button class="button primary">Continuar a la revisión manual</button>`:d.step==='review'?`${emotional('after')}<fieldset><legend>Rúbrica observable · ${skills[d.skill][0]}</legend><p>0: no aparece · 1: intento poco claro · 2: parcial · 3: claro · 4: claro y específico. Sin evidencia suficiente: no puntuar ni guardar todavía; revisa la respuesta.</p>${skills[d.skill].slice(1).map((c,i)=>`<label>${c}<select name="criterion${i}" required><option value="">Seleccionar evidencia</option>${[0,1,2,3,4].map(v=>`<option value="${v}">${v}</option>`).join('')}</select></label>`).join('')}<p>La media de ambos criterios × 25 da la puntuación de esta habilidad y del ejercicio. No infiere tus emociones ni capacidades fuera de esta respuesta.</p></fieldset>${[['positive','Aspectos positivos'],['improve','Aspectos mejorables'],['alternative','Escribe una respuesta alternativa'],['practice','Ejercicio concreto para mejorar']].map(([n,l])=>`<label>${l}<textarea name="${n}" required maxlength="6000" rows="2"></textarea></label>`).join('')}<p>Ejercicio sugerido: resume el mensaje de la otra persona, deja una pausa breve y formula una petición concreta. Si cuesta, practica solo la primera frase.</p><button class="button primary">Guardar evaluación manual</button>`:''}</form>${d.step==='feedback'?`<div class="ev-card"><h4>Evaluación registrada: ${d.exercises.at(-1).score}/100</h4>${[['Aspectos positivos','positive'],['Aspectos mejorables','improve'],['Respuesta alternativa','alternative'],['Ejercicio para mejorar','practice']].map(([l,k])=>`<p><strong>${l}:</strong> ${esc(d.exercises.at(-1)[k])}</p>`).join('')}<p>${d.exercises.at(-1).score<50?'Simplificamos el próximo reto: practica una frase y una petición.':'Repite la situación aplicando tu alternativa. El nivel solo aumenta con varias sesiones consistentes.'}</p><button class="button secondary" id="ev-next">Siguiente ejercicio</button></div>`:''}`;
const form=$('#ev-exercise');Object.entries(d.form).forEach(([k,v])=>{if(form.elements[k])form.elements[k].value=v;});
form.oninput=()=>{d.form=Object.fromEntries(new FormData(form));persist();};
form.onsubmit=e=>{e.preventDefault();if(d.step==='before'){d.before=emotions(form,'before');d.step='response';}else if(d.step==='response'){d.response=form.elements.response.value;d.step='review';}else if(d.step==='review'){const f=new FormData(form),criteria=[Number(f.get('criterion0')),Number(f.get('criterion1'))],score=avg(criteria)*25;d.exercises.push({id:id(),title:d.followup||prompts[d.context][d.level-1],ai:d.aiEvaluation||null,level:d.level,score,skills:{[d.skill]:score},criteria,before:d.before,after:emotions(form,'after'),response:d.response,...Object.fromEntries(['positive','improve','alternative','practice'].map(k=>[k,f.get(k)])),source:d.aiEvaluation?'Gemini · revisada por el usuario':'Manual por rúbrica'});d.step='feedback';}d.form={};persist();coach();};
if($('#ev-next'))$('#ev-next').onclick=()=>{if(d.exercises.at(-1).score<50)d.level=1;d.followup=d.aiEvaluation?.reply||null;d.aiEvaluation=null;d.step='before';d.form={};persist();coach();};
$('#ev-end').onclick=()=>{flushTime();if(!d.exercises.length){notice('Guarda al menos un ejercicio evaluado antes de terminar. El borrador se conserva.');return;}if(d.step!=='feedback'&&!confirm('Hay un ejercicio en curso. Se conservará como borrador dentro de la sesión parcial. ¿Terminar?'))return;data.sessions.push({id:d.id,date:d.date,seconds:Math.round(d.seconds),completed:d.seconds>=600,source:'manual',exercises:d.exercises,pending:d.step!=='feedback'?{step:d.step,form:d.form,before:d.before,response:d.response}:null});data.draft=null;persist();render();};window.RumboAI?.mount(box,d,skills,d.followup||prompts[d.context][d.level-1]);tickLabel();
}
function tickLabel(){const el=$('#ev-timer'),d=data.draft;if(el&&d)el.textContent=`${Math.floor(d.seconds/60)}:${String(Math.floor(d.seconds%60)).padStart(2,'0')} / ${d.target/60} min${d.seconds>=d.target?' · Objetivo de tiempo alcanzado; termina cuando quieras.':''}`;}
window.RumboEvolutionStore=Object.freeze({
 applySyncedEvolution(expectedRaw,next){
  if(broken||storageError||expectedRaw===null||localStorage.getItem(KEY)!==expectedRaw||JSON.stringify(data)!==expectedRaw||!validCopy(next))return false;
  const fields=['real','sessions','goals'];
  for(const field of fields){
   if(new Set(next[field].map(x=>x.id)).size!==next[field].length)return false;
   const cp=next.privateEvolutionSync?.[field];
   if(!cp||!/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(cp.scope)||!Array.isArray(cp.heads)||cp.heads.length>15000||cp.heads.some(h=>!h||!new RegExp('^evolution-'+field+':[a-f0-9]{64}$').test(h.recordId)||!new RegExp('^ev-'+field+':[a-f0-9]{64}$').test(h.revisionId))||new Set(cp.heads.map(h=>h.recordId)).size!==cp.heads.length)return false;
  }
  const changedFields=fields.filter(k=>JSON.stringify(next[k])!==JSON.stringify(data[k]));
  const changed=changedFields.length>0;
  // Diario: aplicar registros remotos sin reconstruir formularios ni perder texto en edición.
  const diaryOnly=changed&&changedFields.every(k=>k==='real');
  if(changed&&!diaryOnly&&(data.draft||root.contains(document.activeElement)||Array.from(root.querySelectorAll('textarea,input:not([type=checkbox])')).some(e=>e.value&&e.type!=='file')))return false;
  const candidate={...data,...Object.fromEntries(fields.map(k=>[k,structuredClone(next[k])])),privateEvolutionSync:structuredClone(next.privateEvolutionSync)};
  try{const raw=JSON.stringify(candidate);if(localStorage.getItem(KEY)!==expectedRaw)return false;localStorage.setItem(KEY,raw);data=candidate;}catch{return false;}
  if(diaryOnly)refreshDiary();else if(changed)render();return true;
 },
 read(){if(broken||storageError)throw Error('Almacenamiento local no disponible');return JSON.parse(JSON.stringify(data));},
 merge(remote){
  if(broken||storageError||!validCopy(remote))throw Error('Copia incompatible o almacenamiento local no disponible');
  const next=JSON.parse(JSON.stringify(data));
  for(const k of ['sessions','real','goals']){
   for(const item of remote[k]){
    const old=next[k].find(x=>x.id===item.id);
    if(!old)next[k].push(item);
    else if(JSON.stringify(old)!==JSON.stringify(item)){
     if(k!=='goals'||old.text!==item.text)throw Error('Versiones distintas de un registro; se conservan ambas copias.');
     const a=Date.parse(old.updatedAt||'')||0,b=Date.parse(item.updatedAt||'')||0;
     if(b>a)next[k][next[k].indexOf(old)]=item;
     else if(a===b&&old.done!==item.done){
      if(a!==0)throw Error('Conflicto simultáneo de objetivo; se conservan ambas copias.');
      next[k][next[k].indexOf(old)]={...old,done:old.done||item.done};
     }
    }
   }
  }
  if(JSON.stringify(next)===JSON.stringify(data))return false;
  const previous=data;data=next;
  if(!persist()){data=previous;throw Error('No se pudo conservar la copia local');}
  // Actualizar el historial incluso cuando hay un campo enfocado, sin destruir formularios.
  refreshDiary();
  // No destruir formularios en edición; mostrar los cambios al siguiente acceso.
  if(!root.contains(document.activeElement)&&!data.draft&&!Array.from(root.querySelectorAll('textarea,input:not([type=checkbox])')).some(e=>e.value&&e.type!=='file'))render();
  return true;
 }
});
if(data.draft)data.draft.lastTick=Date.now();
render();
setInterval(()=>{if(!data.draft||document.hidden)return;flushTime();persist();tickLabel();if(storageError)notice('No se pudo guardar. Exporta tus datos antes de cerrar.');},10000);
document.addEventListener('visibilitychange',()=>{if(data.draft){if(document.hidden)flushTime();else data.draft.lastTick=Date.now();persist();}});
window.addEventListener('pagehide',()=>{if(data.draft){flushTime();persist();}});
})();
