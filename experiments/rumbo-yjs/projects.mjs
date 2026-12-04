import * as Y from 'yjs';
const areas=['Trabajo y empleo','Estudio y oposiciones','Familia','Salud y ejercicio','Hogar y gestiones','Proyectos personales','Descanso'];
const statuses=['Activo','En pausa','Terminado'],priorities=['Alta','Media','Baja'];
const short=(s,n)=>typeof s==='string'&&s.length<=n;
const date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
function day(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&date(s)&&new Date(s).toISOString().slice(0,10)===s;}
const history=h=>h&&short(h.id,100)&&h.id.length>0&&short(h.text,300)&&date(h.at);
const fields=['id','name','area','next','status','priority','due','createdAt'];
function valid(p){return p&&short(p.id,100)&&p.id.length>0&&short(p.name,120)&&p.name.trim()&&areas.includes(p.area)&&short(p.next,250)&&statuses.includes(p.status)&&priorities.includes(p.priority)&&(!p.due||day(p.due))&&date(p.createdAt)&&Array.isArray(p.history)&&p.history.length<=500&&p.history.every(history)&&new Set(p.history.map(h=>h.id)).size===p.history.length;}
export function projectsAdapter(runtime){
 const map=runtime.doc.getMap('projects');
 function get(id){const entry=map.get(id);if(!entry||entry.get('deleted'))throw Error('Project absent or deleted');return entry;}
 function snapshot(entry){const result={};for(const k of fields)if(entry.has(k))result[k]=entry.get(k);result.history=[...entry.get('history').values()].sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id));return result;}
 function insert(p){const entry=new Y.Map(),hist=new Y.Map();for(const k of fields)if(Object.hasOwn(p,k))entry.set(k,p[k]);for(const h of p.history)hist.set(h.id,structuredClone(h));entry.set('history',hist);entry.set('deleted',false);map.set(p.id,entry);}
 return {
 list(){return [...map.values()].filter(e=>!e.get('deleted')).map(snapshot).sort((a,b)=>a.id.localeCompare(b.id));},
 async importInitial(items){if(map.size||!Array.isArray(items)||items.length>1000||!items.every(valid)||new Set(items.map(p=>p.id)).size!==items.length)throw Error('Invalid initial projects');await runtime.save(()=>{for(const p of items)insert(p);});},
 async add(p){if(!valid(p)||map.has(p.id))throw Error('Invalid or duplicate project');await runtime.save(()=>insert(p));},
 async edit(id,patch){const e=get(id);if(!patch||Object.keys(patch).some(k=>!['name','area','next','status','priority','due'].includes(k))||!valid({...snapshot(e),...patch}))throw Error('Invalid project changes');await runtime.save(()=>{for(const [k,v] of Object.entries(patch))e.set(k,v);});},
 async appendHistory(id,h){const e=get(id),hist=e.get('history');if(!history(h)||hist.has(h.id)||hist.size>=500)throw Error('Invalid or duplicate history');await runtime.save(()=>hist.set(h.id,structuredClone(h)));},
 async remove(id){const e=get(id);await runtime.save(()=>e.set('deleted',true));}
 };
}
