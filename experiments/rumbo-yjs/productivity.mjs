const areas=['Trabajo y empleo','Estudio y oposiciones','Familia','Salud y ejercicio','Hogar y gestiones','Proyectos personales','Descanso'];
const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const valid=s=>s&&typeof s.id==='string'&&s.id.length>0&&typeof s.title==='string'&&s.title.length>0&&s.title.length<=120&&areas.includes(s.area)&&validDay(s.date)&&Number.isInteger(s.seconds)&&s.seconds>=60&&s.seconds<=86400&&['temporizador','manual'].includes(s.source);
function canonical(v){return JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);}
export function productivityAdapter(runtime){
 const map=runtime.doc.getMap('productivity:sessions');
 function insert(v){map.set(JSON.stringify([v.id,canonical(v)]),structuredClone(v));}
 return {
 read(){const grouped=new Map(),sessions=[],conflicts=[];for(const v of map.values()){if(!grouped.has(v.id))grouped.set(v.id,[]);grouped.get(v.id).push(v);}for(const [id,variants] of grouped){if(variants.length===1)sessions.push(structuredClone(variants[0]));else conflicts.push({id,variants:structuredClone(variants)});}sessions.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));return {sessions,conflicts};},
 async importInitial(items){if(map.size||!Array.isArray(items)||items.length>15000||!items.every(valid)||new Set(items.map(x=>x.id)).size!==items.length)throw Error('Invalid productivity migration');await runtime.save(()=>{for(const v of items)insert(v);});},
 async add(v){if(!valid(v)||[...map.values()].some(x=>x.id===v.id))throw Error('Invalid or duplicate session');await runtime.save(()=>insert(v));}
 };
}
