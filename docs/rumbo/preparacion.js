(()=>{'use strict';
const root=document.getElementById('mi-preparacion');if(!root)return;
const names=['Administrativo C1 · Concello de Vigo','Auxiliar C2 · Concello de Vigo','Administrativo C1 · Xunta','Subalterno · Concello de Vigo','Subalterno · Xunta'];
const levels=['Pendiente','En aprendizaje','Aprendido','En consolidación','Consolidado'];
const key='rumbo-preparacion-v1';let db={units:[],totals:{},updated:null};let damaged=false,savedRaw=null;
try{const raw=localStorage.getItem(key);savedRaw=raw;if(raw){const x=JSON.parse(raw);if(!Array.isArray(x.units)||!x.totals)throw Error();db=x;}}catch{damaged=true;}
root.innerHTML='<div class="panel-head"><div><div class="eyebrow">OPOSICIONES</div><h2>Mi preparación</h2><p>Aprendizaje y retención por convocatoria.</p></div></div><p>Datos privados de este navegador. Importación manual desde ChatGPT; todavía sin sincronización automática.</p><div id="prep-summary"></div><h3>Registrar unidad o repaso</h3><form id="prep-form"><label>Unidad o artículo<input name="unit" required maxlength="200"></label><label>Convocatorias (selecciona todas las que incluyen esta unidad)</label><div id="prep-exams"></div><label>Nivel observado<select name="level"></select></label><label>Fecha del repaso<input type="date" name="date" required></label><label>Observaciones<textarea name="notes" maxlength="2000"></textarea></label><button class="button primary">Guardar registro</button></form><h3>Temario de referencia</h3><p>Indica el número total de unidades del temario oficial usando la misma granularidad que los registros. Sin total no se calcula el porcentaje.</p><form id="prep-total"><label>Convocatoria<select name="exam"></select></label><label>Total de unidades<input type="number" name="total" min="1" max="100000" required></label><button class="button secondary">Guardar total</button></form><h3>Importar desde ChatGPT</h3><p>Pega un JSON con units: [{unit, exams: [0,2], level: 1, date: "AAAA-MM-DD", notes: ""}]. Los índices de convocatorias siguen el orden mostrado arriba; niveles de 0 a 4. Revisa antes de importar.</p><textarea id="prep-json" rows="5"></textarea><button type="button" class="button secondary" id="prep-import">Importar registros</button><button type="button" class="button secondary" id="prep-export">Exportar copia</button><p role="status" id="prep-status"></p><h3>Últimos registros</h3><div id="prep-history"></div>';
const $=s=>root.querySelector(s),el=(tag,t)=>{const a=document.createElement(tag);a.textContent=t;return a;};const status=t=>{$('#prep-status').textContent=t;};
const form=$('#prep-form'),tot=$('#prep-total');const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());form.elements.date.value=today();
names.forEach((n,i)=>{const l=el('label','');const c=document.createElement('input');c.type='checkbox';c.name='exam';c.value=i;l.append(c,document.createTextNode(' '+n));$('#prep-exams').append(l);tot.elements.exam.add(new Option(n,i));});levels.forEach((n,i)=>form.elements.level.add(new Option(n,i)));
function valid(x){return x&&typeof x.unit==='string'&&x.unit.trim().length>0&&x.unit.length<=200&&Array.isArray(x.exams)&&x.exams.length>0&&x.exams.every(i=>Number.isInteger(i)&&i>=0&&i<names.length)&&Number.isInteger(x.level)&&x.level>=0&&x.level<5&&typeof x.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&!isNaN(Date.parse(x.date))&&x.date<=today()&&typeof (x.notes??'')==='string'&&(x.notes??'').length<=2000;}
function save(next){if(damaged){status('Datos anteriores ilegibles. No se sobrescribirán.');return false;}try{if(localStorage.getItem(key)!==savedRaw)throw Error('Otra pestaña modificó los registros');next.updated=new Date().toISOString();const raw=JSON.stringify(next);localStorage.setItem(key,raw);savedRaw=raw;db=next;window.dispatchEvent(new Event('rumbo:preparation-saved'));render();return true;}catch{status('No se pudo guardar. Conserva una copia.');return false;}}
function merge(items, totals = {}){const map=new Map(db.units.map(x=>[JSON.stringify(x),x]));for(const x of items){const a={unit:x.unit.trim(),exams:[...new Set(x.exams)].sort(),level:x.level,date:x.date,notes:x.notes??''};map.set(JSON.stringify(a),a);}return save({...db,units:[...map.values()],totals:{...db.totals,...totals}});}
function render(){const s=$('#prep-summary');s.replaceChildren();names.forEach((name,i)=>{const card=el('article','');card.className='study-note';card.append(el('h3',name));const latest=new Map();for(const x of db.units.filter(x=>x.exams.includes(i)).sort((a,b)=>a.date.localeCompare(b.date))){latest.set(x.unit.trim().toLocaleLowerCase('es'),x);}const count=[0,0,0,0,0];for(const x of latest.values())count[x.level]++;const total=Number(db.totals[i]);const known=Number.isInteger(total)&&total>=latest.size&&total>0;if(known)count[0]+=total-latest.size;card.append(el('p',known?'Consolidado: '+Math.round(count[4]*100/total)+' % · Estudiado: '+Math.round((total-count[0])*100/total)+' %':'Sin porcentaje: falta un total oficial coherente.'));levels.forEach((n,j)=>{const line=el('div',n+' · '+count[j]+(known?' ('+Math.round(count[j]*100/total)+' %)':''));card.append(line);if(known){const bar=document.createElement('progress');bar.max=total;bar.value=count[j];bar.setAttribute('aria-label',n);card.append(bar);}});s.append(card);});s.append(el('p',db.updated?'Último cambio local: '+new Date(db.updated).toLocaleString('es-ES'):'Sin registros todavía.'));const h=$('#prep-history');h.replaceChildren();db.units.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30).forEach(x=>{const a=el('article','');a.className='study-note';a.append(el('strong',x.unit),el('p',x.date+' · '+levels[x.level]+' · '+x.exams.map(i=>names[i]).join(', ')),el('p',x.notes));h.append(a);});}
form.addEventListener('submit',e=>{e.preventDefault();const d=new FormData(form);const x={unit:d.get('unit'),exams:d.getAll('exam').map(Number),level:Number(d.get('level')),date:d.get('date'),notes:d.get('notes')};if(!valid(x)){status('Comprueba la unidad, fecha y convocatorias.');return;}if(merge([x])){status('Registro guardado. Nivel declarado, no verificado automáticamente.');form.elements.unit.value='';form.elements.notes.value='';}});
tot.addEventListener('submit',e=>{e.preventDefault();const d=new FormData(tot),n=Number(d.get('total'));if(Number.isInteger(n)&&n>0&&n<=100000&&save({...db,totals:{...db.totals,[d.get('exam')]:n}}))status('Total de referencia guardado.');});
function validTotals(totals) {
  return totals !== null && typeof totals === 'object' && !Array.isArray(totals) &&
    Object.entries(totals).every(([index, total]) =>
      names.some((_, i) => String(i) === index) &&
      Number.isInteger(total) && total >= 1 && total <= 100000);
}
$('#prep-import').onclick = () => {
  try {
    const raw = $('#prep-json').value;
    if (raw.length > 1000000) throw Error();
    const data = JSON.parse(raw);
    const totals = data.totals === undefined ? {} : data.totals;
    if (!Array.isArray(data.units) || data.units.length > 2000 ||
        !data.units.every(valid) || !validTotals(totals)) throw Error();
    const entries = Object.entries(totals);
    if (!data.units.length && !entries.length) {
      status('La importación está vacía.');
      return;
    }
    const details = entries.map(([i, total]) => names[i] + ': ' +
      (db.totals[i] !== undefined && db.totals[i] !== total ? db.totals[i] + ' → ' : '') + total);
    const message = ['¿Incorporar ' + data.units.length + ' registros al historial local?', ...details].join('\n');
    if (confirm(message) && merge(data.units, totals)) status('Importación completada.');
  } catch {
    status('JSON inválido. No se modificaron los datos.');
  }
};
$('#prep-export').onclick=()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='rumbo-preparacion.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
render();if(damaged)status('Datos locales ilegibles; no se sobrescribirán.');})();