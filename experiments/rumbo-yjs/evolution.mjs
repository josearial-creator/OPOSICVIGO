import * as Y from 'yjs';
const text=x=>typeof x==='string',id=x=>text(x)&&x.length>0, date=x=>text(x)&&Number.isFinite(Date.parse(x)),num=Number.isFinite;
const emotions=x=>x&&typeof x==='object'&&Object.values(x).every(v=>v===null||(num(v)&&v>=0&&v<=10));
const exercise=e=>e&&id(e.id)&&text(e.title)&&num(e.score)&&e.score>=0&&e.score<=100&&e.skills&&Object.entries(e.skills).every(([k,v])=>/^[0-7]$/.test(k)&&num(v)&&v>=0&&v<=100)&&emotions(e.before)&&emotions(e.after);
const validators={
 real:r=>r&&id(r.id)&&['context','response','felt','improve'].every(k=>text(r[k]))&&date(r.date),
 sessions:s=>s&&id(s.id)&&(s.date===null||date(s.date))&&(s.seconds===null||num(s.seconds)&&s.seconds>=0)&&typeof s.completed==='boolean'&&Array.isArray(s.exercises)&&s.exercises.every(exercise),
 goals:g=>g&&id(g.id)&&text(g.text)&&typeof g.done==='boolean'
};
const names=Object.keys(validators);
function canonical(v){return JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);}
export function evolutionAdapter(runtime){
 const collections=Object.fromEntries(names.map(k=>[k,runtime.doc.getMap('evolution:'+k)]));
 function valid(k,v){if(!Object.hasOwn(validators,k)||!validators[k](v))throw Error('Invalid evolution record');}
 // Immutable records use a per-ID variant map. Differing imported records never silently overwrite.
 function insert(k,v){const map=collections[k];map.set(JSON.stringify([v.id,canonical(v)]),structuredClone(v));}
 function list(k){const result=[],conflicts=[];const grouped=new Map();for(const v of collections[k].values()){if(!grouped.has(v.id))grouped.set(v.id,[]);grouped.get(v.id).push(v);}for(const [id,variants] of grouped){if(variants.length!==1){conflicts.push({id,variants});continue;}const record=structuredClone(variants[0]);if(k==='goals'){const progress=runtime.doc.getMap('evolution:goal-progress').get(id);if(typeof progress==='boolean')record.done=progress;}result.push(record);
 }return {records:result,conflicts};}
 return {
 read(){const data={version:1,draft:null},conflicts=[];for(const k of names){const r=list(k);data[k]=r.records;conflicts.push(...r.conflicts.map(c=>({collection:k,...c})));}return {data,conflicts};},
 async importInitial(d){if(d?.version!==1||names.some(k=>!Array.isArray(d[k])||d[k].some(v=>!validators[k](v))||new Set(d[k].map(v=>v.id)).size!==d[k].length)||names.some(k=>collections[k].size))throw Error('Invalid initial evolution data');if(d.draft!==null&&d.draft!==undefined)throw Error('Keep unfinished training draft separately');await runtime.save(()=>{for(const k of names)for(const v of d[k])insert(k,v);});},
 async add(k,v){valid(k,v);if([...collections[k].values()].some(x=>x.id===v.id))throw Error('Duplicate evolution record');await runtime.save(()=>insert(k,v));},
 async setGoalDone(goalId,done){if(typeof done!=='boolean'||[...collections.goals.values()].filter(x=>x.id===goalId).length!==1)throw Error('Unknown or conflicting goal');await runtime.save(()=>runtime.doc.getMap('evolution:goal-progress').set(goalId,done));}
 };
}
